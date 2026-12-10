import { http } from "@/utils/http";

export type UserResult = {
  success: boolean;
  data: {
    /** 头像 */
    avatar: string;
    /** 用户名 */
    username: string;
    /** 昵称 */
    nickname: string;
    /** 当前登录用户的角色 */
    roles: Array<string>;
    /** 按钮级别权限 */
    permissions: Array<string>;
    /** `token` */
    accessToken: string;
    /** 用于调用刷新`accessToken`的接口时所需的`token` */
    refreshToken: string;
    /** `accessToken`的过期时间（格式'xxxx/xx/xx xx:xx:xx'） */
    expires: Date;
  };
};

export type RefreshTokenResult = {
  success: boolean;
  data: {
    /** `token` */
    accessToken: string;
    /** 用于调用刷新`accessToken`的接口时所需的`token` */
    refreshToken: string;
    /** `accessToken`的过期时间（格式'xxxx/xx/xx xx:xx:xx'） */
    expires: Date;
  };
};


export const getLogin = async (data?: any): Promise<UserResult> => {
  const { carnivalApiBase } = await import("@/utils/carnival-api");
  const response = await fetch(carnivalApiBase() + "/login", {
    method: "POST", headers: {"Content-Type":"application/json"},
    body: JSON.stringify({phone:data.username, password:data.password})
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.message || "登录失败");
  if (!["admin","reviewer"].includes(value.role)) throw Error("请使用主办方管理员账号");
  return {success:true, data:{accessToken:value.token, refreshToken:"", expires:new Date(Date.now()+24*3600000), avatar:"", username:data.username, nickname:"主办方", roles:[value.role], permissions:value.role==="admin"?["*:*:*"]:["review","query","export"]}};
};
export const refreshTokenApi = async (_data?: object): Promise<RefreshTokenResult> => {
  throw Error("请重新登录");
};
