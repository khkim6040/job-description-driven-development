package store

import (
	"context"
	"fmt"
	"net/http"

	"github.com/aws/aws-sdk-go-v2/aws"
	awshttp "github.com/aws/aws-sdk-go-v2/aws/transport/http"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

// DefaultFeaturesTable is the DynamoDB table the seed writes and the serving path reads.
const DefaultFeaturesTable = "user_features"

// batchGetLimit is DynamoDB's own cap on keys per BatchGetItem call.
const batchGetLimit = 100

// FeatureItem is one user's row in DynamoDB: the same projection the Redis hash holds, with the
// per-category counters as a map instead of cat:* fields. The seed writes it; the reader parses it.
type FeatureItem struct {
	UserID       string           `dynamodbav:"user_id"`
	Impressions  int64            `dynamodbav:"impressions"`
	Clicks       int64            `dynamodbav:"clicks"`
	Hides        int64            `dynamodbav:"hides"`
	CTR          float64          `dynamodbav:"ctr"`
	LastEventAt  int64            `dynamodbav:"last_event_at"`
	LastClickAt  int64            `dynamodbav:"last_click_at"`
	LastCategory string           `dynamodbav:"last_category"`
	Categories   map[string]int64 `dynamodbav:"categories"`
	UpdatedAt    int64            `dynamodbav:"updated_at"`
}

// DynamoOptions configures the client. Endpoint is empty against AWS and set for DynamoDB Local.
type DynamoOptions struct {
	Endpoint string
	Table    string
	// MaxConns bounds idle keep-alive connections to the endpoint. The SDK default keeps 10 per
	// host, which at thousands of requests per second turns into constant connection churn.
	MaxConns int
}

// DynamoStore reads feature rows from DynamoDB. Region and credentials come from the standard
// AWS chain (AWS_REGION, AWS_ACCESS_KEY_ID, ...), as they would in production.
type DynamoStore struct {
	client *dynamodb.Client
	table  string
}

// NewDynamo builds the store. SDK retries are left at their defaults: DynamoDB failure handling
// is not part of experiment 01, so this path behaves as an untuned production client would.
func NewDynamo(ctx context.Context, opts DynamoOptions) (*DynamoStore, error) {
	maxConns := opts.MaxConns
	if maxConns <= 0 {
		maxConns = 128
	}
	httpClient := awshttp.NewBuildableClient().WithTransportOptions(func(tr *http.Transport) {
		tr.MaxIdleConns = maxConns
		tr.MaxIdleConnsPerHost = maxConns
	})
	cfg, err := config.LoadDefaultConfig(ctx, config.WithHTTPClient(httpClient))
	if err != nil {
		return nil, fmt.Errorf("load aws config: %w", err)
	}
	client := dynamodb.NewFromConfig(cfg, func(o *dynamodb.Options) {
		if opts.Endpoint != "" {
			o.BaseEndpoint = aws.String(opts.Endpoint)
		}
	})
	table := opts.Table
	if table == "" {
		table = DefaultFeaturesTable
	}
	return &DynamoStore{client: client, table: table}, nil
}

// Client exposes the SDK client to the seed command, so both use the same configuration.
func (s *DynamoStore) Client() *dynamodb.Client { return s.client }

// Table is the table this store reads.
func (s *DynamoStore) Table() string { return s.table }

// Get reads one user with GetItem (eventually consistent, the cheaper read).
func (s *DynamoStore) Get(ctx context.Context, userID string) (FeatureView, error) {
	out, err := s.client.GetItem(ctx, &dynamodb.GetItemInput{
		TableName: aws.String(s.table),
		Key:       userKey(userID),
	})
	if err != nil {
		return FeatureView{}, fmt.Errorf("getitem %s: %w", userID, err)
	}
	if len(out.Item) == 0 {
		return FeatureView{UserID: userID}, nil
	}
	return viewFromItem(userID, out.Item)
}

// BatchGet reads users in chunks of 100 (DynamoDB's limit), retrying keys DynamoDB hands back
// as unprocessed, and returns them in request order.
func (s *DynamoStore) BatchGet(ctx context.Context, userIDs []string) ([]FeatureView, error) {
	found := make(map[string]FeatureView, len(userIDs))
	for start := 0; start < len(userIDs); start += batchGetLimit {
		end := min(start+batchGetLimit, len(userIDs))
		keys := make([]map[string]types.AttributeValue, 0, end-start)
		seen := make(map[string]bool, end-start)
		for _, id := range userIDs[start:end] {
			if !seen[id] { // BatchGetItem rejects duplicate keys in one call
				seen[id] = true
				keys = append(keys, userKey(id))
			}
		}
		request := map[string]types.KeysAndAttributes{s.table: {Keys: keys}}
		// ponytail: unprocessed keys are retried immediately, a few times; add backoff if a real
		// table starts returning them under throttling.
		for attempt := 0; len(request) > 0; attempt++ {
			if attempt == 4 {
				return nil, fmt.Errorf("batchgetitem: keys still unprocessed after %d attempts", attempt)
			}
			out, err := s.client.BatchGetItem(ctx, &dynamodb.BatchGetItemInput{RequestItems: request})
			if err != nil {
				return nil, fmt.Errorf("batchgetitem: %w", err)
			}
			for _, item := range out.Responses[s.table] {
				view, err := viewFromItem("", item)
				if err != nil {
					return nil, err
				}
				found[view.UserID] = view
			}
			request = out.UnprocessedKeys
		}
	}
	views := make([]FeatureView, len(userIDs))
	for i, id := range userIDs {
		if view, ok := found[id]; ok {
			views[i] = view
		} else {
			views[i] = FeatureView{UserID: id}
		}
	}
	return views, nil
}

// PipelineQuality returns zeros: the Kotlin pipeline still writes its counters to Redis and does
// not write to DynamoDB yet, so in this mode there is nothing to report.
func (s *DynamoStore) PipelineQuality(context.Context) (PipelineQuality, error) {
	return PipelineQuality{}, nil
}

// Close is a no-op; the SDK client holds no resources that need releasing.
func (s *DynamoStore) Close() error { return nil }

func userKey(userID string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"user_id": &types.AttributeValueMemberS{Value: userID}}
}

func viewFromItem(userID string, item map[string]types.AttributeValue) (FeatureView, error) {
	var row FeatureItem
	if err := attributevalue.UnmarshalMap(item, &row); err != nil {
		return FeatureView{}, fmt.Errorf("decode feature item: %w", err)
	}
	if userID == "" {
		userID = row.UserID
	}
	categories := make([]CategoryCount, 0, len(row.Categories))
	for name, count := range row.Categories {
		categories = append(categories, CategoryCount{Category: name, Count: count})
	}
	return FeatureView{
		UserID:        userID,
		Found:         true,
		Impressions:   row.Impressions,
		Clicks:        row.Clicks,
		Hides:         row.Hides,
		CTR:           row.CTR,
		LastEventAt:   row.LastEventAt,
		LastClickAt:   row.LastClickAt,
		LastCategory:  row.LastCategory,
		TopCategories: topCategories(categories),
		UpdatedAt:     row.UpdatedAt,
		Source:        "dynamodb",
	}, nil
}
