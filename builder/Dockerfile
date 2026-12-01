FROM ghcr.io/cirrusci/flutter:latest
RUN apt-get update && apt-get install -y --no-install-recommends unzip nodejs && rm -rf /var/lib/apt/lists/*
WORKDIR /builder
COPY server.mjs .
EXPOSE 3100
CMD ["node", "server.mjs"]
