ARG TOOLS_BASE=runtime
FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f AS runtime
RUN apk add --no-cache python3 py3-yaml py3-cryptography ca-certificates && \
    python3 -B -c "import yaml, cryptography; from cryptography.x509.verification import PolicyBuilder; assert int(cryptography.__version__.split('.')[0]) >= 44"

FROM ${TOOLS_BASE}
WORKDIR /opt/ingot-web
COPY tools/ ./
RUN chmod -R a+rX /opt/ingot-web && python3 -B web.py --help >/dev/null
ENTRYPOINT ["python3", "-B", "/opt/ingot-web/web.py"]
