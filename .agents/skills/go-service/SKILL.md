# SKILL: Go Service Development

## Khi nào dùng skill này?
- Viết hoặc sửa code trong `services/*/` (trừ ai-service)
- Tạo mới Go service
- Viết middleware, handler, usecase, repository

---

## Stack
- Go: 1.22+
- Framework: Fiber v2
- ORM: sqlx + raw SQL (KHÔNG dùng GORM)
- Migration: golang-migrate
- Queue: amqp091-go (RabbitMQ)
- Validation: go-playground/validator
- Logging: zerolog
- Config: viper
- Test: testify + gomock

---

## Project Structure (MỌI service đều theo chuẩn này)

```
service-name/
├── cmd/
│   └── main.go              ← Entry point, wiring dependencies
├── internal/
│   ├── config/
│   │   └── config.go        ← Load env, validate config
│   ├── entity/
│   │   └── asset.go         ← Pure structs, KHÔNG có logic
│   ├── repository/
│   │   ├── interface.go     ← Interface definitions
│   │   └── postgres/
│   │       └── asset_repo.go ← SQL queries
│   ├── usecase/
│   │   ├── interface.go     ← Interface definitions
│   │   └── asset_usecase.go ← Business logic
│   ├── handler/
│   │   ├── asset_handler.go ← HTTP handlers
│   │   └── middleware/
│   │       ├── jwt.go
│   │       ├── rate_limit.go
│   │       └── request_id.go
│   ├── queue/
│   │   ├── publisher.go     ← Publish messages to RabbitMQ
│   │   └── consumer.go      ← Consume messages
│   └── dto/
│       ├── request.go       ← Request structs + validation tags
│       └── response.go      ← Response structs
├── pkg/
│   ├── database/
│   │   └── postgres.go      ← DB connection pool
│   ├── cache/
│   │   └── redis.go         ← Redis client
│   └── errors/
│       └── errors.go        ← Custom error types
├── migrations/
│   ├── 000001_create_assets.up.sql
│   └── 000001_create_assets.down.sql
├── Dockerfile
├── go.mod
└── go.sum
```

---

## Coding Patterns

### Handler (KHÔNG có business logic)
```go
func (h *AssetHandler) Create(c *fiber.Ctx) error {
    // 1. Parse request
    var req dto.CreateAssetRequest
    if err := c.BodyParser(&req); err != nil {
        return c.Status(400).JSON(response.Error("Invalid request body"))
    }

    // 2. Validate
    if err := h.validator.Struct(req); err != nil {
        return c.Status(400).JSON(response.ValidationError(err))
    }

    // 3. Get context values
    userID := c.Locals("user_id").(string)

    // 4. Call usecase
    asset, err := h.usecase.CreateAsset(c.Context(), userID, req)
    if err != nil {
        return handleError(c, err)
    }

    // 5. Return response
    return c.Status(201).JSON(response.Success(asset))
}
```

### Usecase (Business logic, KHÔNG biết về HTTP)
```go
func (uc *AssetUsecase) CreateAsset(
    ctx context.Context,
    sellerID string,
    req dto.CreateAssetRequest,
) (*entity.Asset, error) {

    // 1. Check business rules
    exists, err := uc.repo.ExistsByHash(ctx, req.FileHash)
    if err != nil {
        return nil, fmt.Errorf("AssetUsecase.CreateAsset check hash: %w", err)
    }
    if exists {
        return nil, errors.ErrAssetHashExists
    }

    // 2. Build entity
    asset := &entity.Asset{
        ID:       uuid.New().String(),
        SellerID: sellerID,
        FileHash: req.FileHash,
        Price:    req.Price,
    }

    // 3. Save
    if err := uc.repo.Create(ctx, asset); err != nil {
        return nil, fmt.Errorf("AssetUsecase.CreateAsset save: %w", err)
    }

    // 4. Publish event async
    uc.publisher.Publish("asset.created", asset)

    return asset, nil
}
```

### Repository (CHỈ có SQL, KHÔNG có logic)
```go
func (r *AssetRepository) Create(ctx context.Context, asset *entity.Asset) error {
    query := `
        INSERT INTO assets (id, seller_id, file_hash, price, created_at)
        VALUES ($1, $2, $3, $4, NOW())
    `
    _, err := r.db.ExecContext(ctx, query,
        asset.ID, asset.SellerID, asset.FileHash, asset.Price,
    )
    if err != nil {
        return fmt.Errorf("AssetRepository.Create: %w", err)
    }
    return nil
}
```

### Error Types
```go
// pkg/errors/errors.go
var (
    ErrAssetHashExists  = errors.New("asset with this hash already exists")
    ErrAssetNotFound    = errors.New("asset not found")
    ErrAccountBanned    = errors.New("account is banned")
    ErrInsufficientFunds = errors.New("insufficient funds")
    ErrUnauthorized     = errors.New("unauthorized")
)
```

---

## Standard Response Format
```go
// pkg/response/response.go
type APIResponse struct {
    Success bool        `json:"success"`
    Data    interface{} `json:"data,omitempty"`
    Error   *APIError   `json:"error,omitempty"`
    Meta    Meta        `json:"meta"`
}

func Success(data interface{}) APIResponse {
    return APIResponse{Success: true, Data: data, Meta: newMeta()}
}

func Error(msg string) APIResponse {
    return APIResponse{
        Success: false,
        Error:   &APIError{Message: msg},
        Meta:    newMeta(),
    }
}
```

---

## Logging (LUÔN dùng zerolog structured logging)
```go
log.Info().
    Str("service", "asset-service").
    Str("handler", "Create").
    Str("user_id", userID).
    Str("file_hash", req.FileHash).
    Msg("Creating new asset")

// KHÔNG log sensitive data
// ❌ log.Info().Str("private_key", key).Msg("...")
// ❌ log.Info().Str("password", pwd).Msg("...")
```

---

## Test Template
```go
func TestAssetUsecase_CreateAsset_Success(t *testing.T) {
    // Arrange
    ctrl := gomock.NewController(t)
    mockRepo := mock.NewMockAssetRepository(ctrl)
    mockPub  := mock.NewMockPublisher(ctrl)
    uc := NewAssetUsecase(mockRepo, mockPub)

    mockRepo.EXPECT().
        ExistsByHash(gomock.Any(), "0xABC").
        Return(false, nil)
    mockRepo.EXPECT().
        Create(gomock.Any(), gomock.Any()).
        Return(nil)
    mockPub.EXPECT().
        Publish("asset.created", gomock.Any())

    // Act
    asset, err := uc.CreateAsset(context.Background(), "user-1", dto.CreateAssetRequest{
        FileHash: "0xABC",
        Price:    100000,
    })

    // Assert
    assert.NoError(t, err)
    assert.NotNil(t, asset)
    assert.Equal(t, "user-1", asset.SellerID)
}
```

---

## Performance Rules
- LUÔN dùng connection pool (pgxpool hoặc sqlx)
- LUÔN có context timeout cho DB queries: `ctx, cancel := context.WithTimeout(ctx, 5*time.Second)`
- LUÔN dùng `defer cancel()`
- Cache hot data vào Redis với TTL hợp lý
- Dùng Goroutine cho parallel independent operations

---

## References
- `services/api-gateway/` — Gateway mẫu
- `services/user-service/` — Service mẫu đầy đủ
- Fiber docs: https://docs.gofiber.io
