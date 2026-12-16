ARG NGINX_IMAGE=nginx:1.28-alpine
FROM ${NGINX_IMAGE}
COPY default.conf /etc/nginx/conf.d/default.conf
COPY dist/ /usr/share/nginx/html/
# 发布机可能启用 umask 077。只为镜像中的公开站点目录补齐读取和遍历权限。
RUN chmod -R a+rX /usr/share/nginx/html && nginx -t
EXPOSE 3000
