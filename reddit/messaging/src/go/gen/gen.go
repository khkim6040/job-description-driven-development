// Package gen holds the Go code generated from reddit/messaging/proto.
package gen

//go:generate protoc -I ../../../proto --go_out=. --go_opt=paths=source_relative --go_opt=Mevents.proto=reddit-messaging/gen --go_opt=Mcollector.proto=reddit-messaging/gen --go-grpc_out=. --go-grpc_opt=paths=source_relative --go-grpc_opt=Mevents.proto=reddit-messaging/gen --go-grpc_opt=Mcollector.proto=reddit-messaging/gen events.proto collector.proto
