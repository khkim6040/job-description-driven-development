package store

import (
	"testing"

	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
)

// The seed writes FeatureItem and the reader parses it: a renamed attribute must fail here
// rather than serve zeros.
func TestDynamoItemRoundTrip(t *testing.T) {
	item, err := attributevalue.MarshalMap(FeatureItem{
		UserID: "u-7", Impressions: 100, Clicks: 20, CTR: 0.2, LastCategory: "books",
		Categories: map[string]int64{"books": 40, "food": 40, "kids": 5, "beauty": 1},
	})
	if err != nil {
		t.Fatal(err)
	}
	view, err := viewFromItem("", item)
	if err != nil {
		t.Fatal(err)
	}
	if !view.Found || view.UserID != "u-7" || view.Source != "dynamodb" || view.Clicks != 20 || view.CTR != 0.2 {
		t.Fatalf("view: %+v", view)
	}
	want := []CategoryCount{{"books", 40}, {"food", 40}, {"kids", 5}}
	if len(view.TopCategories) != 3 || view.TopCategories[0] != want[0] || view.TopCategories[1] != want[1] || view.TopCategories[2] != want[2] {
		t.Fatalf("top categories: %+v", view.TopCategories)
	}
}
