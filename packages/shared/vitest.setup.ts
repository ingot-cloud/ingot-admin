// Node 的测试进程有 WebCrypto，但没有浏览器的 isSecureContext。
// 生产代码仍然要求安全上下文为 true；这里只给单测补上这个标志。
if (globalThis.isSecureContext !== true && globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "isSecureContext", {
    value: true,
    configurable: true,
  });
}
