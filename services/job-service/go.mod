module github.com/Tuanzeebee/Freelance-Digital/services/job-service

go 1.25.0

require (
	github.com/Tuanzeebee/Freelance-Digital/packages/go-auth v0.0.0-00010101000000-000000000000
	github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan v0.0.0-00010101000000-000000000000
	github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging v0.0.0-00010101000000-000000000000
	github.com/gofiber/fiber/v2 v2.52.12
	github.com/golang-jwt/jwt/v5 v5.3.1
	github.com/google/uuid v1.6.0
	github.com/jackc/pgx/v5 v5.9.2
	github.com/minio/minio-go/v7 v7.0.77
	github.com/rabbitmq/amqp091-go v1.14.0
	github.com/redis/go-redis/v9 v9.7.3
)

require (
	github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity v0.0.0-00010101000000-000000000000
	github.com/andybalholm/brotli v1.2.7 // indirect
	github.com/cespare/xxhash/v2 v2.2.0 // indirect
	github.com/dgryski/go-rendezvous v0.0.0-20200823014737-9f7001d12a5f // indirect
	github.com/dustin/go-humanize v1.0.1 // indirect
	github.com/go-ini/ini v1.67.0 // indirect
	github.com/goccy/go-json v0.10.3 // indirect
	github.com/jackc/pgpassfile v1.0.0 // indirect
	github.com/jackc/pgservicefile v0.0.0-20240606120523-5a60cdf6a761 // indirect
	github.com/jackc/puddle/v2 v2.2.2 // indirect
	github.com/klauspost/compress v1.17.9 // indirect
	github.com/klauspost/cpuid/v2 v2.2.8 // indirect
	github.com/mattn/go-colorable v0.1.13 // indirect
	github.com/mattn/go-isatty v0.0.20 // indirect
	github.com/mattn/go-runewidth v0.0.16 // indirect
	github.com/minio/md5-simd v1.1.2 // indirect
	github.com/rivo/uniseg v0.2.0 // indirect
	github.com/rs/xid v1.6.0 // indirect
	github.com/valyala/bytebufferpool v1.0.0 // indirect
	github.com/valyala/fasthttp v1.51.0 // indirect
	github.com/valyala/tcplisten v1.0.0 // indirect
	golang.org/x/crypto v0.26.0 // indirect
	golang.org/x/image v0.45.0 // indirect
	golang.org/x/net v0.28.0 // indirect
	golang.org/x/sync v0.22.0 // indirect
	golang.org/x/sys v0.47.0 // indirect
	golang.org/x/text v0.41.0 // indirect
)

replace github.com/Tuanzeebee/Freelance-Digital/packages/go-auth => ../../packages/go-auth

replace github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan => ../../packages/go-filescan

replace github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging => ../../packages/go-imaging

replace github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity => ../../packages/go-profanity
