# PDF probe (throwaway, not product code)

Source behind the numbers in the PE-1 spec, section 9. Run outside the repo:

    mkdir p && cd p && go mod init probe && cp <here>/main.go.txt main.go
    go get github.com/klippa-app/go-pdfium@v1.21.5 && go mod tidy
    CGO_ENABLED=0 go build -o probe .                       # arm64: GOOS=linux GOARCH=arm64
    python3 <here>/mkpdf.py fx
    taskset -c 0 ./probe render fx/ok_text.pdf              # env: PAGES WASM_MIB TIMEOUT CACHE FREE INTERP
    ./probe defaultfs /etc/hostname                         # library default: opens host files
    ./probe fs /etc/hostname                                # empty FSConfig: refused
