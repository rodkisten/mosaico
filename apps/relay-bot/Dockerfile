FROM debian:trixie AS build
ARG TELEGRAM_REVISION
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git g++ cmake ninja-build gperf libssl-dev zlib1g-dev && rm -rf /var/lib/apt/lists/*
RUN git init /src && git -C /src remote add origin https://github.com/tdlib/telegram-bot-api.git && git -C /src fetch --depth=1 origin "$TELEGRAM_REVISION" && git -C /src checkout --detach FETCH_HEAD && git -C /src submodule update --init --recursive
RUN cmake -S /src -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/out && cmake --build /build --parallel 2 && cmake --install /build

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3t64 zlib1g libstdc++6 && rm -rf /var/lib/apt/lists/* && mkdir -p /var/lib/telegram-bot-api
COPY --from=build /out/bin/telegram-bot-api /usr/local/bin/
WORKDIR /var/lib/telegram-bot-api
EXPOSE 8081
ENTRYPOINT ["telegram-bot-api", "--local", "--http-port=8081", "--dir=/var/lib/telegram-bot-api"]
