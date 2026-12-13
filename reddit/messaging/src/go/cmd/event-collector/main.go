// event-collector receives batches from feed-service over gRPC, writes them to analytics-events
// and answers only after acks=all. Each batch is one produce call in internal.AckLog.
package main

import (
	"context"
	"log"
	"net"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"reddit-messaging/gen"
	"reddit-messaging/internal"
)

type server struct {
	gen.UnimplementedEventCollectorServer
	cl       *kgo.Client
	schemaID int
	acks     *internal.AckLog
}

func (s *server) Collect(ctx context.Context, req *gen.CollectRequest) (*gen.CollectResponse, error) {
	records := make([]*kgo.Record, len(req.Events))
	for i, e := range req.Events {
		value, err := internal.Encode(s.schemaID, 1, e) // AnalyticsEvent is message 1
		if err != nil {
			return nil, status.Error(codes.InvalidArgument, err.Error())
		}
		records[i] = &kgo.Record{Value: value}
	}
	start := time.Now()
	err := s.cl.ProduceSync(ctx, records...).FirstErr()
	s.acks.Add(start, len(records), err)
	if err != nil {
		return nil, status.Error(codes.Unavailable, err.Error())
	}
	return &gen.CollectResponse{}, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	cl := internal.NewClient(kgo.ClientID("event-collector"), kgo.DefaultProduceTopic("analytics-events"))
	defer cl.Close()
	acks := internal.OpenAckLog("event-collector")
	defer acks.Close()

	lis, err := net.Listen("tcp", ":9090")
	if err != nil {
		log.Fatal(err)
	}
	srv := grpc.NewServer()
	gen.RegisterEventCollectorServer(srv, &server{cl: cl, schemaID: internal.SchemaID(ctx, "analytics-events-value"), acks: acks})
	done := make(chan struct{})
	go func() {
		<-ctx.Done()
		srv.GracefulStop()
		close(done)
	}()
	if err := srv.Serve(lis); err != nil {
		log.Fatal(err)
	}
	<-done
}
