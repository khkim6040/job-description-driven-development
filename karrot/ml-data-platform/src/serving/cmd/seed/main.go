// Command feature-seed creates the DynamoDB feature table (on-demand capacity) and writes
// SEED_USERS deterministic users, u-1..u-N, with the same formulas as the Kotlin seed runner,
// so a load test against FEATURE_STORE=dynamodb has hits.
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"strconv"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"feature-serving/internal/store"
)

var categories = []string{"fashion", "books", "electronics", "food", "furniture", "sports", "beauty", "kids"}

func main() {
	logger := log.New(os.Stdout, "feature-seed ", log.LstdFlags|log.LUTC)
	ctx := context.Background()
	users, err := strconv.Atoi(envOr("SEED_USERS", "5000"))
	if err != nil || users <= 0 {
		logger.Fatalf("SEED_USERS must be a positive integer")
	}
	s, err := store.NewDynamo(ctx, store.DynamoOptions{
		Endpoint: os.Getenv("DYNAMODB_ENDPOINT"),
		Table:    envOr("DYNAMODB_TABLE", store.DefaultFeaturesTable),
	})
	if err != nil {
		logger.Fatal(err)
	}
	client, table := s.Client(), s.Table()

	if err := createTable(ctx, client, table); err != nil {
		logger.Fatalf("create table %s: %v", table, err)
	}
	now := time.Now().UnixMilli()
	batch := make([]types.WriteRequest, 0, 25)
	for i := 1; i <= users; i++ {
		item, err := attributevalue.MarshalMap(itemFor(i, now))
		if err != nil {
			logger.Fatal(err)
		}
		batch = append(batch, types.WriteRequest{PutRequest: &types.PutRequest{Item: item}})
		if len(batch) == 25 || i == users { // BatchWriteItem takes at most 25 items
			if err := write(ctx, client, table, batch); err != nil {
				logger.Fatalf("write: %v", err)
			}
			batch = batch[:0]
		}
	}
	logger.Printf("seeded %d users into %s", users, table)
}

func createTable(ctx context.Context, client *dynamodb.Client, table string) error {
	_, err := client.CreateTable(ctx, &dynamodb.CreateTableInput{
		TableName:            aws.String(table),
		BillingMode:          types.BillingModePayPerRequest,
		AttributeDefinitions: []types.AttributeDefinition{{AttributeName: aws.String("user_id"), AttributeType: types.ScalarAttributeTypeS}},
		KeySchema:            []types.KeySchemaElement{{AttributeName: aws.String("user_id"), KeyType: types.KeyTypeHash}},
	})
	var exists *types.ResourceInUseException
	if err != nil && !errors.As(err, &exists) {
		return err
	}
	return dynamodb.NewTableExistsWaiter(client).Wait(ctx, &dynamodb.DescribeTableInput{TableName: aws.String(table)}, time.Minute)
}

func write(ctx context.Context, client *dynamodb.Client, table string, batch []types.WriteRequest) error {
	request := map[string][]types.WriteRequest{table: batch}
	for attempt := 0; len(request) > 0; attempt++ {
		if attempt == 5 {
			return errors.New("items still unprocessed after 5 attempts")
		}
		out, err := client.BatchWriteItem(ctx, &dynamodb.BatchWriteItemInput{RequestItems: request})
		if err != nil {
			return err
		}
		request = out.UnprocessedItems
	}
	return nil
}

// itemFor mirrors SeedRunner.kt: same impressions/clicks/category formulas per user index.
func itemFor(i int, now int64) store.FeatureItem {
	impressions := int64(20 + (i*37)%180)
	clicks := impressions / int64(max(1, 4+i%6))
	primary := categories[i%len(categories)]
	secondary := categories[(i*3+1)%len(categories)]
	secondaryImpressions := (impressions + 2) / 3 // impressions n with n%3 == 0 go to secondary
	counts := map[string]int64{primary: impressions - secondaryImpressions + clicks}
	counts[secondary] += secondaryImpressions
	var hides int64
	if i%7 == 0 {
		hides = 1
	}
	return store.FeatureItem{
		UserID:       "u-" + strconv.Itoa(i),
		Impressions:  impressions,
		Clicks:       clicks,
		Hides:        hides,
		CTR:          float64(clicks) / float64(impressions),
		LastEventAt:  now,
		LastClickAt:  now,
		LastCategory: primary,
		Categories:   counts,
		UpdatedAt:    now,
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
