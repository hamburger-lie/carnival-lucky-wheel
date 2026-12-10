/** 局域网访问管理端时，API 默认跟当前主机名走 3000 端口 */
export function carnivalApiBase(): string {
  const configured = import.meta.env.VITE_CARNIVAL_API as string | undefined;
  if (configured) return configured.replace(/\/$/, "");
  if (typeof location !== "undefined" && location.hostname) {
    const proto = location.protocol === "https:" ? "https:" : "http:";
    return `${proto}//${location.hostname}:3000`;
  }
  return "http://127.0.0.1:3000";
}