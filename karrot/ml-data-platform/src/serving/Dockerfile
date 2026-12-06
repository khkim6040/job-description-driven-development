# Build the Go gRPC serving binary, then ship it on a distroless image: no shell, no package
# manager, and an entrypoint that can health-check itself (`-healthcheck`).
FROM golang:1.24-bookworm AS build

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /out/feature-serving ./cmd/server \
    && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /out/feature-seed ./cmd/seed

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/feature-serving /out/feature-seed /
USER nonroot:nonroot
EXPOSE 50051 8080
ENTRYPOINT ["/feature-serving"]
