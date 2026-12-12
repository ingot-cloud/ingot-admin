/** 浏览器路径去掉前端 `/api` 前缀。查询串保留原始字节，不含 `?`。 */
export function gatewayPathAndQuery(wire: string): { path: string; query: string } {
  const hash = wire.indexOf("#");
  const noHash = hash === -1 ? wire : wire.slice(0, hash);
  const queryAt = noHash.indexOf("?");
  const query = queryAt === -1 ? "" : noHash.slice(queryAt + 1);
  let path = queryAt === -1 ? noHash : noHash.slice(0, queryAt);
  const scheme = path.indexOf("://");
  if (scheme !== -1) {
    const start = path.indexOf("/", scheme + 3);
    path = start === -1 ? "/" : path.slice(start);
  }
  if (path.startsWith("/api/")) path = path.slice(4);
  else if (path === "/api") path = "/";
  return { path, query };
}
