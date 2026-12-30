FROM ghcr.io/stubbi/katago-server:1.8.1-cpu

ADD --checksum=sha256:637746e44f0efe00ad1245a50aa9bbf0716efe364c43965ead97bd6835d84ab5 --chmod=644 \
    https://media.katagotraining.org/uploaded/networks/models_extra/b18c384nbt-humanv0.bin.gz /app/human.bin.gz
ENV KATAGO_HUMAN_MODEL_PATH=/app/human.bin.gz

COPY analysis.cfg /app/analysis_config.cfg
