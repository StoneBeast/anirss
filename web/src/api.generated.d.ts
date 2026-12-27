// 由 npm run generate:api 生成，请勿手改。
// OpenAPI SHA-256: 675f31c72d938856cb635e2e0d6a64a782302c0104ecacb4dbdb5706aebe643b
export interface paths {
    "/api/auth/bypass": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            username: string;
                            csrfToken: string;
                            sessionType: string;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 4096；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        username: string;
                        /** Format: password */
                        password: string;
                        /**
                         * @description 只有布尔 false 关闭记住会话
                         * @default true
                         */
                        remember?: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            username: string;
                            csrfToken: string;
                            sessionType: string;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            pauseBypass: boolean;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/logout-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 4096；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: password */
                        currentPassword: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            revoked: number;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 4096；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: password */
                        currentPassword: string;
                        /** Format: password */
                        newPassword: string;
                        /** @description 省略或空白保留用户名 */
                        username?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            username: string;
                            csrfToken: string;
                            sessionType: string;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/recover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 4096；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /**
                         * Format: password
                         * @description 一次性恢复码
                         */
                        recoveryCode: string;
                        /** Format: password */
                        newPassword: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/recovery-code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 4096；Content-Type 不决定解析规则。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /**
                         * Format: password
                         * @description 满足首次生成条件时可省略
                         */
                        currentPassword?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                            recoveryCode: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/security": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 16384；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: password */
                        currentPassword: string;
                        /** @description 省略保留原值，否则按真值转换 */
                        bypassEnabled?: boolean;
                        bypassAllowlist?: string | string[];
                        trustedProxies?: string | string[];
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/setup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 4096；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /**
                         * @description 省略或空字符串时使用 admin
                         * @default admin
                         */
                        username?: string;
                        /**
                         * Format: password
                         * @description 管理员密码
                         */
                        password: string;
                        /**
                         * @description 只有布尔 false 关闭记住会话
                         * @default true
                         */
                        remember?: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            username: string;
                            csrfToken: string;
                            sessionType: string;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description 匿名可访问；可携带现有会话，始终按轮询方式验证且不续期。 */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 按需签发、更新或清除 Cookie；可有多条独立响应头。 */
                        "Set-Cookie"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            corrupt: true;
                            /** @constant */
                            initialized: true;
                            /** @constant */
                            authenticated: false;
                            error: string;
                        } | {
                            /** @constant */
                            corrupt: false;
                            bypassEligible: boolean;
                            bypassPaused: boolean;
                            initialized: boolean;
                            /** @constant */
                            authenticated: false;
                            username: string;
                            csrfToken: string;
                            currentClientIp: string;
                        } | {
                            /** @constant */
                            corrupt: false;
                            bypassEligible: boolean;
                            bypassPaused: boolean;
                            /** @constant */
                            initialized: true;
                            /** @constant */
                            authenticated: true;
                            username: string;
                            csrfToken: string;
                            sessionType: string;
                            security: {
                                username: string;
                                initialized: boolean;
                                activeSessions: number;
                                hasRecoveryCode: boolean;
                                recoveryCodeMask: string;
                                recoveryCodePrompt: boolean;
                                canGenerateRecoveryCodeWithoutPassword: boolean;
                                bypass: {
                                    enabled: boolean;
                                    allowlist: string[];
                                };
                                trustedProxies: string[];
                                envTrustedProxies: string[];
                                currentClientIp: string;
                                currentPeerIp: string;
                                viaTrustedProxy: boolean;
                            };
                        };
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/bases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            bases: ({
                                id: string;
                                name: string;
                                url: string;
                                note: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 名称，最多 60 字符 */
                        name: string;
                        /** @description 站点基础地址 */
                        url: string;
                        /** @description 备注 */
                        note?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            base: {
                                id: string;
                                name: string;
                                url: string;
                                note: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/bases/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 未传字段保留；URL 更新关联追番地址 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 名称，最多 60 字符 */
                        name?: string;
                        /** @description 站点基础地址 */
                        url?: string;
                        /** @description 备注 */
                        note?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            base: {
                                id: string;
                                name: string;
                                url: string;
                                note: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            };
                            affected: number;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        delete: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/check-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Accepted */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            started: number;
                            total: number;
                            queued: number;
                            checking: number;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/cover/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description private, no-store */
                        "Cache-Control"?: string;
                        /** @description sandbox */
                        "Content-Security-Policy"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "image/*": Blob;
                        "application/octet-stream": Blob;
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/downloads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    limit?: string | string[];
                };
                header?: {
                    "Accept-Encoding"?: string;
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description Accept-Encoding */
                        Vary?: string;
                        /** @description gzip 时返回 */
                        "Content-Encoding"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            downloads: ({
                                id: string;
                                status: string;
                                dedupe: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        delete: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            cleared: number;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/downloads/{id}/allow-redownload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            record: {
                                id: string;
                                status: string;
                                dedupe: boolean;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/downloads/{id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            ok: boolean;
                            record: {
                                id?: string;
                                status: string;
                                error: string;
                                dedupe?: boolean;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description JSON 附件，文件名包含导出日期 */
                        "Content-Disposition"?: string;
                        /** @description no-store */
                        "Cache-Control"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            app: "anirss";
                            version: string;
                            exportedAt: string;
                            note: string;
                            qb: {
                                baseUrl: string;
                                username: string;
                                skipTlsVerify: boolean;
                            };
                            proxy: {
                                enabled: boolean;
                                type: string;
                                host: string;
                                port: number;
                                username: string;
                                hasPassword: boolean;
                                noProxy: string;
                                skipTlsVerify: boolean;
                                scopes?: string[];
                                configured: boolean;
                                label: string;
                            };
                            hardlink: {
                                mode: string;
                                videoExts: string;
                                subExts: string;
                                excludeDirs: string;
                                excludeTags: string;
                                includeFonts: boolean;
                                stripRoot: boolean;
                                renamePattern: string;
                                defaultDest: string;
                            };
                            paths: ({
                                id: string;
                                name: string;
                                layout: string;
                                isDefault: boolean;
                                root?: string;
                                path?: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            })[];
                            subs: ({
                                id: string;
                                enabled: boolean;
                                skippedItemKeys: string[];
                                seen: {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            })[];
                            extras: ({
                                id: string;
                                name: string;
                                source: string;
                                hardlink: {
                                    dest: string;
                                    layout: string;
                                    season: number;
                                    enabled: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                };
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            extras: ({
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 下载子目录留空时使用任务名称，已展开名称模板时不重复追加 */
                        useTaskNameFolder?: boolean;
                        /** @description 仅布尔 true 开启 */
                        expandDownloadName?: boolean;
                        savePath?: string;
                        downloadLibraryId?: string;
                        libraryId?: string;
                        seriesName?: string;
                        downloadFolder?: string;
                        /** @description 仅布尔 true 开启 */
                        qbDefaultPath?: boolean;
                        category?: string;
                        tags?: string;
                        /** @description 下载器任务暂停 */
                        paused?: boolean | number | string | null;
                        hardlinkDest?: string;
                        /** @description 季号，截断至 0～999 */
                        season?: number | string | null;
                        /** @description 仅布尔 false 关闭 */
                        hardlinkEnabled?: boolean;
                        /** @description 重命名 */
                        rename?: boolean | number | string | null;
                        /** @description 集号偏移 */
                        offset?: number | string | null;
                        /** @description 兼容旧整体偏移字段 */
                        videoOffset?: number | string | null;
                        /** @description 字幕偏移，空字符串或 null 跟随整体偏移 */
                        subOffset?: number | string | null;
                        /** @description 磁力链接 */
                        magnet: string;
                        /** @description 可自动推导名称 */
                        name?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            extra: {
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/preview-paths": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 下载子目录留空时使用任务名称，已展开名称模板时不重复追加 */
                        useTaskNameFolder?: boolean;
                        /** @description 仅布尔 true 开启 */
                        expandDownloadName?: boolean;
                        savePath?: string;
                        downloadLibraryId?: string;
                        libraryId?: string;
                        seriesName?: string;
                        downloadFolder?: string;
                        /** @description 仅布尔 true 开启 */
                        qbDefaultPath?: boolean;
                        category?: string;
                        tags?: string;
                        /** @description 下载器任务暂停 */
                        paused?: boolean | number | string | null;
                        hardlinkDest?: string;
                        /** @description 季号，截断至 0～999 */
                        season?: number | string | null;
                        /** @description 仅布尔 false 关闭 */
                        hardlinkEnabled?: boolean;
                        /** @description 重命名 */
                        rename?: boolean | number | string | null;
                        /** @description 集号偏移 */
                        offset?: number | string | null;
                        /** @description 兼容旧整体偏移字段 */
                        videoOffset?: number | string | null;
                        /** @description 字幕偏移，空字符串或 null 跟随整体偏移 */
                        subOffset?: number | string | null;
                        name?: string;
                        magnet?: string;
                        fileName?: string;
                        /** @description 最多 300 条；省略或空数组时预览单条 */
                        entries?: ({
                            name?: string;
                            magnet?: string;
                            fileName?: string;
                            /** @description 条目季号，覆盖全局 */
                            season?: number | string | null;
                        } & {
                            [key: string]: unknown;
                        })[];
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            entries: ({
                                name: string;
                                savePath: string;
                                destResolved: string;
                            } | {
                                name: string;
                                error: string;
                            })[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            extras: ({
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            })[];
                            ok: boolean;
                            at: number;
                            missing: number;
                            error?: string;
                            hardlinked?: number;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 12582912；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 下载子目录留空时使用任务名称，已展开名称模板时不重复追加 */
                        useTaskNameFolder?: boolean;
                        /** @description 仅布尔 true 开启 */
                        expandDownloadName?: boolean;
                        savePath?: string;
                        downloadLibraryId?: string;
                        libraryId?: string;
                        seriesName?: string;
                        downloadFolder?: string;
                        /** @description 仅布尔 true 开启 */
                        qbDefaultPath?: boolean;
                        category?: string;
                        tags?: string;
                        /** @description 下载器任务暂停 */
                        paused?: boolean | number | string | null;
                        hardlinkDest?: string;
                        /** @description 季号，截断至 0～999 */
                        season?: number | string | null;
                        /** @description 仅布尔 false 关闭 */
                        hardlinkEnabled?: boolean;
                        /** @description 重命名 */
                        rename?: boolean | number | string | null;
                        /** @description 集号偏移 */
                        offset?: number | string | null;
                        /** @description 兼容旧整体偏移字段 */
                        videoOffset?: number | string | null;
                        /** @description 字幕偏移，空字符串或 null 跟随整体偏移 */
                        subOffset?: number | string | null;
                        /** @description 种子文件名 */
                        fileName?: string;
                        /** @description Base64 或 data URL 形式的种子文件，解码后不超过 8 MiB */
                        fileBase64: string;
                        /** @description 可自动推导名称 */
                        name?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            extra: {
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        delete: {
            parameters: {
                query?: {
                    deleteTorrent?: string;
                    deleteFiles?: string;
                };
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            deletedTorrent: boolean;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/{id}/hardlink": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 目录为空取消 */
                        dest?: string;
                        seriesName?: string;
                        /** @description 0～999 */
                        season?: number | string | null;
                        /** @description 省略保留现值 */
                        enabled?: boolean | number | string | null;
                        /** @description 省略保留现值 */
                        rename?: boolean | number | string | null;
                        /** @description 整体偏移 */
                        offset?: number | string | null;
                        /** @description 兼容原整体偏移字段 */
                        videoOffset?: number | string | null;
                        /** @description 空字符串或 null 跟随整体偏移 */
                        subOffset?: number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            extra: {
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            ok: boolean;
                            extra: {
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            };
                            result: {
                                ok: boolean;
                                linked: number;
                                copied: number;
                                existed: number;
                                conflicts: number;
                                subs: number;
                                error: string;
                                files: number;
                                videos: number;
                                missing: number;
                                failed: number;
                                bytes: number;
                                samples: string[];
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/{id}/subs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        delete: {
            parameters: {
                query?: {
                    name?: string | string[];
                    all?: string;
                };
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            removed: number;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/{id}/subs/fetch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description HTTP(S) 字幕文件或压缩包链接 */
                        url: string;
                        /** @description 字幕标识，最多 64 字符；空字符串清除标识 */
                        label?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            added: {
                                name: string;
                                size: number;
                            }[];
                            skipped: {
                                name: string;
                                reason: string;
                            }[];
                            link: {
                                ok: boolean;
                                linked: number;
                                copied: number;
                                existed: number;
                                conflicts: number;
                                subs: number;
                                error: string;
                            } | null;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/extras/{id}/subs/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 67108864；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 一次 1–20 个文件或压缩包，逐项校验 */
                        files: ({
                            /** @description 文件名 */
                            name: string;
                            /** @description Base64 文件内容 */
                            data: string;
                        } & {
                            [key: string]: unknown;
                        })[];
                        /** @description 字幕标识，最多 64 字符；空字符串清除标识 */
                        label?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            added: {
                                name: string;
                                size: number;
                            }[];
                            skipped: {
                                name: string;
                                reason: string;
                            }[];
                            link: {
                                ok: boolean;
                                linked: number;
                                copied: number;
                                existed: number;
                                conflicts: number;
                                subs: number;
                                error: string;
                            } | null;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/guess-episode": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 文本最多 400 字符，处理最多 50 个非空行 */
                        text: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            results: {
                                input: string;
                                episode: number | null;
                                from: number | null;
                                to: number | null;
                                kind: string;
                                label: string;
                                source: string;
                            }[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/hardlink": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 省略字段保留，绝对目录与模板由业务处理器验证 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description mirror 为镜像模式，否则 season */
                        mode?: string;
                        videoExts?: string;
                        subExts?: string;
                        excludeDirs?: string;
                        excludeTags?: string;
                        /** @description 是否包含字体 */
                        includeFonts?: boolean | number | string | null;
                        /** @description 是否剥离根目录 */
                        stripRoot?: boolean | number | string | null;
                        /** @description 必须包含 episode 或 episode2 模板变量 */
                        renamePattern?: string;
                        /** @description 默认绝对目录，空值解除 */
                        defaultDest?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            hardlink: {
                                mode: string;
                                videoExts: string;
                                subExts: string;
                                excludeDirs: string;
                                excludeTags: string;
                                includeFonts: boolean;
                                stripRoot: boolean;
                                renamePattern: string;
                                defaultDest: string;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/hardlink/probe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query: {
                    path: string | string[];
                };
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            probe: {
                                path: string;
                                exists: boolean;
                                nearest: string;
                                writable: boolean;
                                message: string;
                                mode?: string;
                                owner?: string;
                                ownAcl?: boolean;
                                euid?: number;
                                egid?: number;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            app: string;
                            version: string;
                            socket: boolean;
                            port: number | null;
                            uptime: number;
                        };
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/image": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query: {
                    url: string | string[];
                };
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description private, no-store */
                        "Cache-Control"?: string;
                        /** @description sandbox */
                        "Content-Security-Policy"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "image/*": Blob;
                        "application/octet-stream": Blob;
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 12582912；Content-Type 不决定解析规则。 可直接导入或使用 data 包裹旧备份；至少包含一项可导入配置。已配置的本机连接及凭据保持不变；尚未配置时可导入非密码连接项，导入后清理缓存；忽略备份密码。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 旧版站点，归一化后可能使用内置站点 */
                        bases?: ({
                            /** @description 名称，最多 60 字符 */
                            name?: string;
                            /** @description 站点基础地址 */
                            url?: string;
                            /** @description 备注 */
                            note?: string;
                        } & {
                            [key: string]: unknown;
                        })[];
                        /** @description 兼容存储记录和旧路径格式 */
                        paths?: ({
                            /** @description 媒体库预设名称，最多 60 字符 */
                            name?: string;
                            /** @description 绝对根目录 */
                            root?: string;
                            /** @description 相对布局模板 */
                            layout?: string;
                            /** @description 兼容旧目录字段；省略 root 时使用 */
                            path?: string;
                            /** @description 旧路径模板 */
                            template?: string;
                        } & {
                            [key: string]: unknown;
                        })[];
                        /** @description 持久化追番记录；保留扩展字段 */
                        subs?: ({
                            /** @description 站点 ID；使用站点时填写 path */
                            baseId?: string;
                            /** @description 相对路径或完整 URL */
                            path?: string;
                            /** @description 完整 RSS URL */
                            url?: string;
                            /** @description 包含正则 */
                            include?: string;
                            /** @description 排除正则 */
                            exclude?: string;
                            /** @description 默认忽略大小写 */
                            ignoreCase?: boolean | number | string | null;
                            /** @description 追番名称；新增时可自动解析，最多 80 字符 */
                            name?: string;
                            /** @description 直接指定下载目录 */
                            savePath?: string;
                            /** @description 媒体库预设 ID */
                            libraryId?: string;
                            /** @description 季号 */
                            librarySeason?: number | string | null;
                            seriesName?: string;
                            category?: string;
                            tags?: string;
                            /** @description 1～1440 分钟，新增时默认 10 */
                            intervalMin?: number | string | null;
                            /** @description 1～50，新增时默认 5 */
                            maxPerCheck?: number | string | null;
                            /** @description 新增时默认开启，兼容 true/false、1/0 及对应字符串，其余值按默认规则 */
                            enabled?: boolean | number | string | null;
                            id?: string;
                            seen?: {
                                [key: string]: unknown;
                            };
                            skippedItemKeys?: string[];
                        } & {
                            [key: string]: unknown;
                        })[];
                        /** @description 持久化补番记录；导入后按便携记录清理运行状态 */
                        extras?: ({
                            /** @description 下载子目录留空时使用任务名称，已展开名称模板时不重复追加 */
                            useTaskNameFolder?: boolean;
                            /** @description 仅布尔 true 开启 */
                            expandDownloadName?: boolean;
                            savePath?: string;
                            downloadLibraryId?: string;
                            libraryId?: string;
                            seriesName?: string;
                            downloadFolder?: string;
                            /** @description 仅布尔 true 开启 */
                            qbDefaultPath?: boolean;
                            category?: string;
                            tags?: string;
                            /** @description 下载器任务暂停 */
                            paused?: boolean | number | string | null;
                            hardlinkDest?: string;
                            /** @description 季号，截断至 0～999 */
                            season?: number | string | null;
                            /** @description 仅布尔 false 关闭 */
                            hardlinkEnabled?: boolean;
                            /** @description 重命名 */
                            rename?: boolean | number | string | null;
                            /** @description 集号偏移 */
                            offset?: number | string | null;
                            /** @description 兼容旧整体偏移字段 */
                            videoOffset?: number | string | null;
                            /** @description 字幕偏移，空字符串或 null 跟随整体偏移 */
                            subOffset?: number | string | null;
                            id?: string;
                            name?: string;
                            source?: string;
                            magnet?: string;
                            fileName?: string;
                            hardlink?: {
                                [key: string]: unknown;
                            };
                            hash?: string;
                            createdAt?: number;
                        } & {
                            [key: string]: unknown;
                        })[];
                        qb?: {
                            /** @description WebUI 基础地址 */
                            baseUrl?: string;
                            username?: string;
                            /** @description 省略保留现有值 */
                            skipTlsVerify?: boolean | number | string | null;
                        } & {
                            [key: string]: unknown;
                        };
                        proxy?: {
                            /** @description 代理开关 */
                            enabled?: boolean | number | string | null;
                            /** @description http、https 或 socks5，兼容 socks5h */
                            type?: string;
                            host?: string;
                            /** @description 代理端口 */
                            port?: number | string | null;
                            username?: string;
                            /** @description 直连规则 */
                            noProxy?: string;
                            /** @description 证书校验选项 */
                            skipTlsVerify?: boolean | number | string | null;
                            /** @description Next 七类业务范围，省略沿用原值，空数组表示全部直连 */
                            scopes?: string[];
                        } & {
                            [key: string]: unknown;
                        };
                        hardlink?: {
                            /** @description mirror 为镜像模式，否则 season */
                            mode?: string;
                            videoExts?: string;
                            subExts?: string;
                            excludeDirs?: string;
                            excludeTags?: string;
                            /** @description 是否包含字体 */
                            includeFonts?: boolean | number | string | null;
                            /** @description 是否剥离根目录 */
                            stripRoot?: boolean | number | string | null;
                            /**
                             * @deprecated
                             * @description 兼容接收旧备份中的此字段，但导入时忽略，归一化使用默认模板；修改请调用 PUT /api/hardlink。
                             */
                            renamePattern?: string;
                            /** @description 默认绝对目录，空值解除 */
                            defaultDest?: string;
                        } & {
                            [key: string]: unknown;
                        };
                        data?: {
                            /** @description 旧版站点，归一化后可能使用内置站点 */
                            bases?: ({
                                /** @description 名称，最多 60 字符 */
                                name?: string;
                                /** @description 站点基础地址 */
                                url?: string;
                                /** @description 备注 */
                                note?: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                            /** @description 兼容存储记录和旧路径格式 */
                            paths?: ({
                                /** @description 媒体库预设名称，最多 60 字符 */
                                name?: string;
                                /** @description 绝对根目录 */
                                root?: string;
                                /** @description 相对布局模板 */
                                layout?: string;
                                /** @description 兼容旧目录字段；省略 root 时使用 */
                                path?: string;
                                /** @description 旧路径模板 */
                                template?: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                            /** @description 持久化追番记录；保留扩展字段 */
                            subs?: ({
                                /** @description 站点 ID；使用站点时填写 path */
                                baseId?: string;
                                /** @description 相对路径或完整 URL */
                                path?: string;
                                /** @description 完整 RSS URL */
                                url?: string;
                                /** @description 包含正则 */
                                include?: string;
                                /** @description 排除正则 */
                                exclude?: string;
                                /** @description 默认忽略大小写 */
                                ignoreCase?: boolean | number | string | null;
                                /** @description 追番名称；新增时可自动解析，最多 80 字符 */
                                name?: string;
                                /** @description 直接指定下载目录 */
                                savePath?: string;
                                /** @description 媒体库预设 ID */
                                libraryId?: string;
                                /** @description 季号 */
                                librarySeason?: number | string | null;
                                seriesName?: string;
                                category?: string;
                                tags?: string;
                                /** @description 1～1440 分钟，新增时默认 10 */
                                intervalMin?: number | string | null;
                                /** @description 1～50，新增时默认 5 */
                                maxPerCheck?: number | string | null;
                                /** @description 新增时默认开启，兼容 true/false、1/0 及对应字符串，其余值按默认规则 */
                                enabled?: boolean | number | string | null;
                                id?: string;
                                seen?: {
                                    [key: string]: unknown;
                                };
                                skippedItemKeys?: string[];
                            } & {
                                [key: string]: unknown;
                            })[];
                            /** @description 持久化补番记录；导入后按便携记录清理运行状态 */
                            extras?: ({
                                /** @description 下载子目录留空时使用任务名称，已展开名称模板时不重复追加 */
                                useTaskNameFolder?: boolean;
                                /** @description 仅布尔 true 开启 */
                                expandDownloadName?: boolean;
                                savePath?: string;
                                downloadLibraryId?: string;
                                libraryId?: string;
                                seriesName?: string;
                                downloadFolder?: string;
                                /** @description 仅布尔 true 开启 */
                                qbDefaultPath?: boolean;
                                category?: string;
                                tags?: string;
                                /** @description 下载器任务暂停 */
                                paused?: boolean | number | string | null;
                                hardlinkDest?: string;
                                /** @description 季号，截断至 0～999 */
                                season?: number | string | null;
                                /** @description 仅布尔 false 关闭 */
                                hardlinkEnabled?: boolean;
                                /** @description 重命名 */
                                rename?: boolean | number | string | null;
                                /** @description 集号偏移 */
                                offset?: number | string | null;
                                /** @description 兼容旧整体偏移字段 */
                                videoOffset?: number | string | null;
                                /** @description 字幕偏移，空字符串或 null 跟随整体偏移 */
                                subOffset?: number | string | null;
                                id?: string;
                                name?: string;
                                source?: string;
                                magnet?: string;
                                fileName?: string;
                                hardlink?: {
                                    [key: string]: unknown;
                                };
                                hash?: string;
                                createdAt?: number;
                            } & {
                                [key: string]: unknown;
                            })[];
                            qb?: {
                                /** @description WebUI 基础地址 */
                                baseUrl?: string;
                                username?: string;
                                /** @description 省略保留现有值 */
                                skipTlsVerify?: boolean | number | string | null;
                            } & {
                                [key: string]: unknown;
                            };
                            proxy?: {
                                /** @description 代理开关 */
                                enabled?: boolean | number | string | null;
                                /** @description http、https 或 socks5，兼容 socks5h */
                                type?: string;
                                host?: string;
                                /** @description 代理端口 */
                                port?: number | string | null;
                                username?: string;
                                /** @description 直连规则 */
                                noProxy?: string;
                                /** @description 证书校验选项 */
                                skipTlsVerify?: boolean | number | string | null;
                                /** @description Next 七类业务范围，省略沿用原值，空数组表示全部直连 */
                                scopes?: string[];
                            } & {
                                [key: string]: unknown;
                            };
                            hardlink?: {
                                /** @description mirror 为镜像模式，否则 season */
                                mode?: string;
                                videoExts?: string;
                                subExts?: string;
                                excludeDirs?: string;
                                excludeTags?: string;
                                /** @description 是否包含字体 */
                                includeFonts?: boolean | number | string | null;
                                /** @description 是否剥离根目录 */
                                stripRoot?: boolean | number | string | null;
                                /**
                                 * @deprecated
                                 * @description 兼容接收旧备份中的此字段，但导入时忽略，归一化使用默认模板；修改请调用 PUT /api/hardlink。
                                 */
                                renamePattern?: string;
                                /** @description 默认绝对目录，空值解除 */
                                defaultDest?: string;
                            } & {
                                [key: string]: unknown;
                            };
                        } & {
                            [key: string]: unknown;
                        };
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            note: string;
                            imported: {
                                [key: string]: number;
                            };
                            passwordsCleared: {
                                qb: boolean;
                                proxy: boolean;
                            };
                            totals: {
                                bases: number;
                                paths: number;
                                subs: number;
                                extras: number;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            logs: (({
                                at: number;
                                level: string;
                                msg: string;
                            } & {
                                [key: string]: unknown;
                            }) | unknown)[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 按对应预览执行；源和目标不能重叠，不覆盖现有文件 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId?: string;
                        /** @description 番剧名称 */
                        name: string;
                        /** @description 模板季号 */
                        season: number | string | null;
                        /** @description 独立源目录 */
                        source: string;
                        /** @description 媒体库根目录（也可选择 libraryId） */
                        library?: string;
                        /** @description 集数偏移，-999 到 999 的整数 */
                        offset?: number | string | null;
                        /** @description 仅布尔 true 开启重命名 */
                        rename?: boolean;
                        /** @description 执行时使用对应预览返回的令牌；计划或文件变化后须重新预览 */
                        token: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            source: string;
                            library: string;
                            seriesFolder: string;
                            seasonFolder: string;
                            folders: string[];
                            destRoot: string;
                            scanned: number;
                            skipped: number;
                            unmatchedSubtitles: number;
                            rows: {
                                source: string;
                                target: string;
                                status: string;
                                reason: string;
                                kind: string;
                            }[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/directories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 空字符串或省略列出可访问根目录 */
                        path?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            current: string;
                            parent: string | null;
                            authorized?: boolean;
                            directories: {
                                name: string;
                                path: string;
                            }[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 仅预览计划，不修改媒体文件；使用 libraryId 或绝对 library 目录 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId?: string;
                        /** @description 番剧名称 */
                        name: string;
                        /** @description 模板季号 */
                        season: number | string | null;
                        /** @description 独立源目录 */
                        source: string;
                        /** @description 媒体库根目录（也可选择 libraryId） */
                        library?: string;
                        /** @description 集数偏移，-999 到 999 的整数 */
                        offset?: number | string | null;
                        /** @description 仅布尔 true 开启重命名 */
                        rename?: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            source: string;
                            library: string;
                            seriesFolder: string;
                            seasonFolder: string;
                            folders: string[];
                            destRoot: string;
                            scanned: number;
                            skipped: number;
                            unmatchedSubtitles: number;
                            rows: {
                                source: string;
                                target: string;
                                status: string;
                                reason: string;
                                kind: string;
                            }[];
                            token: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/rename/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 只执行经对应预览验证的计划，不覆盖已有文件 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId?: string;
                        /** @description 番剧名称 */
                        name?: string;
                        /** @description 模板使用的系列名称 */
                        seriesName?: string;
                        /** @description 模板季号 */
                        season?: number | string | null;
                        /** @description 操作目录；提供 libraryId 时从预设展开 */
                        target?: string;
                        /** @description episode、replace 或 regex */
                        rule: string;
                        /** @description 集数偏移，-999 到 999 的整数 */
                        offset?: number | string | null;
                        /** @description 查找文字或正则，非空且最多 240 字符 */
                        find?: string;
                        /** @description 替换内容，最多 240 字符，可为空 */
                        replacement?: string;
                        /** @description 正则处理 full、extension 或默认文件名主干 */
                        part?: string;
                        /** @description 正则全局匹配 */
                        matchAll?: boolean;
                        /** @description 区分大小写 */
                        caseSensitive?: boolean;
                        /** @description 执行时使用对应预览返回的令牌；计划或文件变化后须重新预览 */
                        token: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            directory: string;
                            rows: {
                                source: string;
                                target: string;
                                status: string;
                                reason: string;
                            }[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/rename/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 指定 target 或展开 libraryId；episode 规则要求名称，replace/regex 规则要求查找与替换字段 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId?: string;
                        /** @description 番剧名称 */
                        name?: string;
                        /** @description 模板使用的系列名称 */
                        seriesName?: string;
                        /** @description 模板季号 */
                        season?: number | string | null;
                        /** @description 操作目录；提供 libraryId 时从预设展开 */
                        target?: string;
                        /** @description episode、replace 或 regex */
                        rule: string;
                        /** @description 集数偏移，-999 到 999 的整数 */
                        offset?: number | string | null;
                        /** @description 查找文字或正则，非空且最多 240 字符 */
                        find?: string;
                        /** @description 替换内容，最多 240 字符，可为空 */
                        replacement?: string;
                        /** @description 正则处理 full、extension 或默认文件名主干 */
                        part?: string;
                        /** @description 正则全局匹配 */
                        matchAll?: boolean;
                        /** @description 区分大小写 */
                        caseSensitive?: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            directory: string;
                            rows: {
                                source: string;
                                target: string;
                                status: string;
                                reason: string;
                            }[];
                            token: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 请求过于频繁，可能包含 Retry-After */
                429: {
                    headers: {
                        /** @description 等待秒数 */
                        "Retry-After"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 模板展开失败可能在 200 的 import.error 中返回 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId: string;
                        /** @description 番剧名称 */
                        name?: string;
                        /** @description 模板使用的系列名称 */
                        seriesName?: string;
                        /** @description 模板季号 */
                        season?: number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            root: string;
                            import: {
                                path: string;
                                folders: string[];
                            } | {
                                error: string;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/subtitles/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 12582912；Content-Type 不决定解析规则。 按预览执行，不覆盖已有文件 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId?: string;
                        /** @description 番剧名称 */
                        name?: string;
                        /** @description 模板使用的系列名称 */
                        seriesName?: string;
                        /** @description 模板季号 */
                        season?: number | string | null;
                        /** @description 操作目录；提供 libraryId 时从预设展开 */
                        target?: string;
                        /** @description 字幕来源目录；省略时使用上传文件 */
                        source?: string;
                        /** @description 1–100 个上传文件，解码后合计不超过 8 MiB，解压字幕另有 64 MiB 和数量上限 */
                        files?: ({
                            /** @description 文件名 */
                            name: string;
                            /** @description Base64 文件内容 */
                            data: string;
                        } & {
                            [key: string]: unknown;
                        })[];
                        /** @description 字幕集数偏移，-999 到 999 的整数 */
                        subtitleOffset?: number | string | null;
                        /** @description 执行时使用对应预览返回的令牌；计划或文件变化后须重新预览 */
                        token: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            directory: string;
                            rows: {
                                source: string;
                                target: string;
                                status: string;
                                reason: string;
                            }[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media-library/subtitles/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 12582912；Content-Type 不决定解析规则。 指定 target 或展开 libraryId，选择字幕来源目录或上传文件 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 选中的媒体库预设 */
                        libraryId?: string;
                        /** @description 番剧名称 */
                        name?: string;
                        /** @description 模板使用的系列名称 */
                        seriesName?: string;
                        /** @description 模板季号 */
                        season?: number | string | null;
                        /** @description 操作目录；提供 libraryId 时从预设展开 */
                        target?: string;
                        /** @description 字幕来源目录；省略时使用上传文件 */
                        source?: string;
                        /** @description 1–100 个上传文件，解码后合计不超过 8 MiB，解压字幕另有 64 MiB 和数量上限 */
                        files?: ({
                            /** @description 文件名 */
                            name: string;
                            /** @description Base64 文件内容 */
                            data: string;
                        } & {
                            [key: string]: unknown;
                        })[];
                        /** @description 字幕集数偏移，-999 到 999 的整数 */
                        subtitleOffset?: number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            directory: string;
                            rows: {
                                source: string;
                                target: string;
                                status: string;
                                reason: string;
                            }[];
                            token: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/paths": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            paths: ({
                                id: string;
                                name: string;
                                layout: string;
                                isDefault: boolean;
                                root?: string;
                                path?: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 root 或兼容 path 指定目录，新增不改变默认目录 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 媒体库预设名称，最多 60 字符 */
                        name: string;
                        /** @description 绝对根目录 */
                        root?: string;
                        /** @description 相对布局模板 */
                        layout?: string;
                        /** @description 兼容旧目录字段；省略 root 时使用 */
                        path?: string;
                        /** @description 旧路径模板 */
                        template?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            path: {
                                id: string;
                                name: string;
                                layout: string;
                                isDefault: boolean;
                                root?: string;
                                path?: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/paths/default-download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 空字符串清除默认目录 */
                        libraryId: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            libraryId: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/paths/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 省略字段沿用；修改前验证关联追番目录 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 媒体库预设名称，最多 60 字符 */
                        name?: string;
                        /** @description 绝对根目录 */
                        root?: string;
                        /** @description 相对布局模板 */
                        layout?: string;
                        /** @description 兼容旧目录字段；省略 root 时使用 */
                        path?: string;
                        /** @description 旧路径模板 */
                        template?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            path: {
                                id: string;
                                name: string;
                                layout: string;
                                isDefault: boolean;
                                root?: string;
                                path?: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        delete: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 完整 RSS URL 或站点加路径 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 站点 ID；使用站点时填写 path */
                        baseId?: string;
                        /** @description 相对路径或完整 URL */
                        path?: string;
                        /** @description 完整 RSS URL */
                        url?: string;
                        /** @description 包含正则 */
                        include?: string;
                        /** @description 排除正则 */
                        exclude?: string;
                        /** @description 仅布尔 false 关闭忽略大小写，其他值均开启 */
                        ignoreCase?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            url: string;
                            feedTitle: string;
                            fetchedAt: number;
                            total: number;
                            matched: number;
                            truncated: boolean;
                            items: ({
                                key: string;
                                title: string;
                                link: string;
                                torrentUrl: string;
                                pubDate: number;
                                pubDateText: string;
                                size: number;
                                description: string;
                                matched: boolean;
                                reason: string;
                                downloadable: boolean;
                                seen: boolean;
                                skipped: boolean;
                                downloaded: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/proxy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 同目标且未显式输入密码时保留旧密码；跨目标清除旧密码 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 代理开关 */
                        enabled?: boolean | number | string | null;
                        /** @description http、https 或 socks5，兼容 socks5h */
                        type?: string;
                        host?: string;
                        /** @description 代理端口 */
                        port?: number | string | null;
                        username?: string;
                        /**
                         * Format: password
                         * @description 留空按目标及操作规则继承
                         */
                        password?: string;
                        /** @description 直连规则 */
                        noProxy?: string;
                        /** @description 证书校验选项 */
                        skipTlsVerify?: boolean | number | string | null;
                        /** @description Next 七类业务范围，省略沿用原值，空数组表示全部直连 */
                        scopes?: string[];
                        /** @description 显式清除保存密码 */
                        clearPassword?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            proxy: {
                                enabled: boolean;
                                type: string;
                                host: string;
                                port: number;
                                username: string;
                                hasPassword: boolean;
                                noProxy: string;
                                skipTlsVerify: boolean;
                                scopes?: string[];
                                configured: boolean;
                                label: string;
                                passwordCleared: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/proxy/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 兼容顶层代理字段或 proxy 对象；连接失败仍返回 200 和 ok:false */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 代理开关 */
                        enabled?: boolean | number | string | null;
                        /** @description http、https 或 socks5，兼容 socks5h */
                        type?: string;
                        host?: string;
                        /** @description 代理端口 */
                        port?: number | string | null;
                        username?: string;
                        /**
                         * Format: password
                         * @description 留空按目标及操作规则继承
                         */
                        password?: string;
                        /** @description 直连规则 */
                        noProxy?: string;
                        /** @description 证书校验选项 */
                        skipTlsVerify?: boolean | number | string | null;
                        /** @description Next 七类业务范围，省略沿用原值，空数组表示全部直连 */
                        scopes?: string[];
                        /** @description 仅布尔 false 禁止继承 */
                        useSavedPassword?: boolean;
                        proxy?: {
                            /** @description 代理开关 */
                            enabled?: boolean | number | string | null;
                            /** @description http、https 或 socks5，兼容 socks5h */
                            type?: string;
                            host?: string;
                            /** @description 代理端口 */
                            port?: number | string | null;
                            username?: string;
                            /**
                             * Format: password
                             * @description 留空按目标及操作规则继承
                             */
                            password?: string;
                            /** @description 直连规则 */
                            noProxy?: string;
                            /** @description 证书校验选项 */
                            skipTlsVerify?: boolean | number | string | null;
                            /** @description Next 七类业务范围，省略沿用原值，空数组表示全部直连 */
                            scopes?: string[];
                            useSavedPassword?: boolean;
                        } & {
                            [key: string]: unknown;
                        };
                        /** @description 测试 URL，默认蜜柑首页 */
                        url?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            ok: boolean;
                            at: number;
                            url: string;
                            finalUrl?: string;
                            status: number;
                            bytes: number;
                            durationMs: number;
                            proxy: {
                                enabled: boolean;
                                type: string;
                                host: string;
                                port: number;
                                username: string;
                                hasPassword: boolean;
                                noProxy: string;
                                skipTlsVerify: boolean;
                                scopes?: string[];
                                configured: boolean;
                                label: string;
                            };
                            error: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/qb/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 同目标且未显式输入密码时保留旧密码；跨目标清除，变更后可能失去验证状态 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description WebUI 基础地址 */
                        baseUrl?: string;
                        username?: string;
                        /**
                         * Format: password
                         * @description 留空按目标及操作规则继承
                         */
                        password?: string;
                        /** @description 省略保留现有值 */
                        skipTlsVerify?: boolean | number | string | null;
                        /** @description 显式清除保存密码 */
                        clearPassword?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            qb: {
                                baseUrl: string;
                                username: string;
                                hasPassword: boolean;
                                skipTlsVerify: boolean;
                                verifiedAt: number;
                                lastTest: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                passwordCleared: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/qb/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    force?: string;
                };
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: false;
                            at: number;
                            error: string;
                        } | {
                            /** @constant */
                            ok: true;
                            at: number;
                            version: string;
                            webapi: string;
                            dlSpeed: number;
                            upSpeed: number;
                            dlTotal: number;
                            upTotal: number;
                            connectionStatus: string;
                            activeCount: number;
                            fetchedAt: number;
                            active: {
                                hash: string;
                                name: string;
                                size: number;
                                progress: number;
                                dlspeed: number;
                                upspeed: number;
                                state: string;
                                eta: number;
                                savePath: string;
                            }[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/qb/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 可测试未保存配置；会记录测试状态，同目标且凭据、TLS 设置一致时更新验证时间 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description WebUI 基础地址 */
                        baseUrl?: string;
                        username?: string;
                        /**
                         * Format: password
                         * @description 留空按目标及操作规则继承
                         */
                        password?: string;
                        /** @description 省略保留现有值 */
                        skipTlsVerify?: boolean | number | string | null;
                        /** @description 只有布尔 false 禁止同目标继承 */
                        useSavedPassword?: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            version: string;
                            webapi: string;
                            defaultSavePath: string;
                            baseUrl: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 完整 URL 或站点加路径 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 站点 ID；使用站点时填写 path */
                        baseId?: string;
                        /** @description 相对路径或完整 URL */
                        path?: string;
                        /** @description 完整 RSS URL */
                        url?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            url: string;
                            name: string;
                            feedTitle: string;
                            meta: {
                                [key: string]: unknown;
                            } | null;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query: {
                    q: string | string[];
                    baseId?: string | string[];
                    limit?: string | string[];
                    phase?: string | string[];
                };
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            query: string;
                            baseId: string;
                            baseName: string;
                            searchedAt: number;
                            phase: "core" | "full";
                            partial: boolean;
                            enriched: boolean;
                            pending: boolean;
                            homePending?: boolean;
                            totalEpisodes: number;
                            results: ({
                                bangumiId: string;
                                title: string;
                                cover: string;
                                homeUrl: string;
                                airWeekday: string;
                                episodes: string;
                                episodeTotal: number;
                                bgmUrl: string;
                                matched: number;
                                hitCount: number;
                                fromWorks: boolean;
                                order: number;
                                subgroups: ({
                                    id: string;
                                    name: string;
                                    matched: number;
                                    sampleTitle: string;
                                    episodeCount: number;
                                    episodeText: string;
                                    batch: boolean;
                                    specials: number;
                                    exact: boolean;
                                    rssUrl: string;
                                    countSource?: string;
                                    rssItems?: number;
                                    sizeMin: number;
                                    sizeMax: number;
                                    sizeCount: number;
                                    batchSize: number;
                                    batchLabel: string;
                                    batchCount: number;
                                } & {
                                    [key: string]: unknown;
                                })[];
                            } & {
                                [key: string]: unknown;
                            })[];
                            timings: {
                                total: number;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 站点搜索完成但没有匹配的番剧（SEARCH_EMPTY） */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/state": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "If-None-Match"?: string;
                    "Accept-Encoding"?: string;
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        /** @description 状态版本标识 */
                        ETag?: string;
                        /** @description Accept-Encoding */
                        Vary?: string;
                        /** @description gzip 时返回 */
                        "Content-Encoding"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            app: {
                                name: string;
                                version: string;
                                startedAt: number;
                                serverTime: number;
                                dataDir: string;
                                revision: number;
                            };
                            qb: {
                                baseUrl: string;
                                username: string;
                                hasPassword: boolean;
                                skipTlsVerify: boolean;
                                verifiedAt: number;
                                lastTest: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                            };
                            proxy: {
                                enabled: boolean;
                                type: string;
                                host: string;
                                port: number;
                                username: string;
                                hasPassword: boolean;
                                noProxy: string;
                                skipTlsVerify: boolean;
                                scopes?: string[];
                                configured: boolean;
                                label: string;
                            };
                            hardlink: {
                                mode: string;
                                videoExts: string;
                                subExts: string;
                                excludeDirs: string;
                                excludeTags: string;
                                includeFonts: boolean;
                                stripRoot: boolean;
                                renamePattern: string;
                                defaultDest: string;
                            };
                            bases: ({
                                id: string;
                                name: string;
                                url: string;
                                note: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            })[];
                            paths: ({
                                id: string;
                                name: string;
                                layout: string;
                                isDefault: boolean;
                                root?: string;
                                path?: string;
                                createdAt?: unknown;
                            } & {
                                [key: string]: unknown;
                            })[];
                            subs: ({
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            })[];
                            extras: ({
                                id: string;
                                name: string;
                                source: string;
                                paused: boolean;
                                ok: boolean;
                                error: string;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                                libraryId: string;
                                seriesName: string;
                                subs: {
                                    name: string;
                                    label: string;
                                    size: number;
                                    at: number;
                                }[];
                                qb: {
                                    [key: string]: unknown;
                                } | unknown[] | null;
                                hardlink: ({
                                    dest: string;
                                    destResolved: string;
                                    enabled: boolean;
                                    done: boolean;
                                    rename: boolean;
                                    offset: number;
                                    subOffset: number | null;
                                } & {
                                    [key: string]: unknown;
                                }) | null;
                            } & {
                                [key: string]: unknown;
                            })[];
                            downloads: ({
                                id: string;
                                status: string;
                                dedupe: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                            logs: (({
                                at: number;
                                level: string;
                                msg: string;
                            } & {
                                [key: string]: unknown;
                            }) | unknown)[];
                            checkingIds: string[];
                            stats: {
                                subs: number;
                                enabled: number;
                                due: number;
                                downloadsToday: number;
                                downloadsTotal: number;
                                failed: number;
                                pending: number;
                                checking: number;
                                queued: number;
                                bases: number;
                                paths: number;
                            };
                        };
                    };
                };
                /** @description Not Modified */
                304: {
                    headers: {
                        /** @description 状态版本标识 */
                        ETag?: string;
                        /** @description Accept-Encoding */
                        Vary?: string;
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            subs: ({
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 站点加路径或完整 RSS URL；缺失名称会尝试自动解析。新增可能首次检查下载。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 站点 ID；使用站点时填写 path */
                        baseId?: string;
                        /** @description 相对路径或完整 URL */
                        path?: string;
                        /** @description 完整 RSS URL */
                        url?: string;
                        /** @description 包含正则 */
                        include?: string;
                        /** @description 排除正则 */
                        exclude?: string;
                        /** @description 默认忽略大小写 */
                        ignoreCase?: boolean | number | string | null;
                        /** @description 追番名称；新增时可自动解析，最多 80 字符 */
                        name?: string;
                        /** @description 直接指定下载目录 */
                        savePath?: string;
                        /** @description 媒体库预设 ID */
                        libraryId?: string;
                        /** @description 季号 */
                        librarySeason?: number | string | null;
                        seriesName?: string;
                        category?: string;
                        tags?: string;
                        /** @description 1～1440 分钟，新增时默认 10 */
                        intervalMin?: number | string | null;
                        /** @description 1～50，新增时默认 5 */
                        maxPerCheck?: number | string | null;
                        /** @description 新增时默认开启，兼容 true/false、1/0 及对应字符串，其余值按默认规则 */
                        enabled?: boolean | number | string | null;
                        /** @description 默认只记录已有匹配，兼容 true/false、1/0 及对应字符串，其余值按默认规则 */
                        downloadExisting?: boolean | number | string | null;
                        /** @description 默认获取番组信息，兼容 true/false、1/0 及对应字符串，其余值按默认规则 */
                        fetchMeta?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            sub: {
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            };
                            check: {
                                subId: string;
                                feedTitle: string;
                                at: number;
                                total: number;
                                newCount: number;
                                matchedCount: number;
                                skippedCount: number;
                                downloaded: number;
                                duplicates: number;
                                failed: number;
                                seedOnly: boolean;
                                durationMs: number;
                                truncated: boolean;
                                items: ({
                                    key: string;
                                    title: string;
                                    link: string;
                                    torrentUrl: string;
                                    pubDate: number;
                                    pubDateText: string;
                                    size: number;
                                    description: string;
                                    matched: boolean;
                                    reason: string;
                                    downloadable: boolean;
                                    seen: boolean;
                                    skipped: boolean;
                                    downloaded: boolean;
                                    episode: number | null;
                                    episodeLabel: string;
                                    episodeKind: string;
                                } & {
                                    [key: string]: unknown;
                                })[];
                            } | null;
                            warning: string;
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 省略字段沿用；地址变化后重新播种并更新元数据 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 站点 ID；使用站点时填写 path */
                        baseId?: string;
                        /** @description 相对路径或完整 URL */
                        path?: string;
                        /** @description 完整 RSS URL */
                        url?: string;
                        /** @description 包含正则 */
                        include?: string;
                        /** @description 排除正则 */
                        exclude?: string;
                        /** @description 默认忽略大小写 */
                        ignoreCase?: boolean | number | string | null;
                        /** @description 追番名称；新增时可自动解析，最多 80 字符 */
                        name?: string;
                        /** @description 直接指定下载目录 */
                        savePath?: string;
                        /** @description 媒体库预设 ID */
                        libraryId?: string;
                        /** @description 季号 */
                        librarySeason?: number | string | null;
                        seriesName?: string;
                        category?: string;
                        tags?: string;
                        /** @description 1～1440 分钟，新增时默认 10 */
                        intervalMin?: number | string | null;
                        /** @description 1～50，新增时默认 5 */
                        maxPerCheck?: number | string | null;
                        /** @description 新增时默认开启，兼容 true/false、1/0 及对应字符串，其余值按默认规则 */
                        enabled?: boolean | number | string | null;
                        /** @description 清空本订阅已见与已有下载去重 */
                        resetSeen?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            sub: {
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        delete: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 省略时 true，传值按真值转换 */
                        download?: boolean | number | string | null;
                        /** @description 仅布尔 true 开启 */
                        includeExisting?: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            subId: string;
                            feedTitle: string;
                            at: number;
                            total: number;
                            newCount: number;
                            matchedCount: number;
                            skippedCount: number;
                            downloaded: number;
                            duplicates: number;
                            failed: number;
                            seedOnly: boolean;
                            durationMs: number;
                            truncated: boolean;
                            items: ({
                                key: string;
                                title: string;
                                link: string;
                                torrentUrl: string;
                                pubDate: number;
                                pubDateText: string;
                                size: number;
                                description: string;
                                matched: boolean;
                                reason: string;
                                downloadable: boolean;
                                seen: boolean;
                                skipped: boolean;
                                downloaded: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 条目键 */
                        key: string;
                        /** @description 强制重新下载，仍不能下载已跳过条目 */
                        force?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            ok: boolean;
                            record: {
                                id?: string;
                                status: string;
                                error: string;
                                dedupe?: boolean;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/download-existing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            subId: string;
                            feedTitle: string;
                            at: number;
                            total: number;
                            newCount: number;
                            matchedCount: number;
                            skippedCount: number;
                            downloaded: number;
                            duplicates: number;
                            failed: number;
                            seedOnly: boolean;
                            durationMs: number;
                            truncated: boolean;
                            items: ({
                                key: string;
                                title: string;
                                link: string;
                                torrentUrl: string;
                                pubDate: number;
                                pubDateText: string;
                                size: number;
                                description: string;
                                matched: boolean;
                                reason: string;
                                downloadable: boolean;
                                seen: boolean;
                                skipped: boolean;
                                downloaded: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            cached: false;
                            at: number;
                            feedTitle: string;
                            items: ({
                                key: string;
                                title: string;
                                link: string;
                                torrentUrl: string;
                                pubDate: number;
                                pubDateText: string;
                                size: number;
                                description: string;
                                matched: boolean;
                                reason: string;
                                downloadable: boolean;
                                seen: boolean;
                                skipped: boolean;
                                downloaded: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                        } | {
                            /** @constant */
                            cached: true;
                            at: number;
                            feedTitle: string;
                            items: ({
                                key: string;
                                title: string;
                                link: string;
                                torrentUrl: string;
                                pubDate: number;
                                pubDateText: string;
                                size: number;
                                description: string;
                                matched: boolean;
                                reason: string;
                                downloadable: boolean;
                                seen: boolean;
                                skipped: boolean;
                                downloaded: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                            total: number;
                            truncated: boolean;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/meta": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            sub: {
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            url: string;
                            feedTitle: string;
                            fetchedAt: number;
                            total: number;
                            matched: number;
                            truncated: boolean;
                            items: ({
                                key: string;
                                title: string;
                                link: string;
                                torrentUrl: string;
                                pubDate: number;
                                pubDateText: string;
                                size: number;
                                description: string;
                                matched: boolean;
                                reason: string;
                                downloadable: boolean;
                                seen: boolean;
                                skipped: boolean;
                                downloaded: boolean;
                                episode: number | null;
                                episodeLabel: string;
                                episodeKind: string;
                            } & {
                                [key: string]: unknown;
                            })[];
                            sub: {
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            };
                            newCount: number;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/reset": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            sub: {
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                                clearedRecords: number;
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/skip-item": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        put: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody: {
                content: {
                    "application/json": {
                        /** @description 非空缓存条目键 */
                        key: string;
                        /** @description 必须为布尔值 */
                        skipped: boolean;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            item: {
                                key: string;
                                skipped: boolean;
                                seen: boolean;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 业务状态冲突 */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游服务或业务连接失败 */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 上游请求超时 */
                504: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/subs/{id}/toggle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            /** @description 推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。 原始字节上限 2097152；Content-Type 不决定解析规则。 */
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description 省略时反转启用状态，传值按真值转换 */
                        enabled?: boolean | number | string | null;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @constant */
                            ok: true;
                            sub: {
                                id: string;
                                name?: unknown;
                                url?: unknown;
                                include: string;
                                exclude: string;
                                ignoreCase: boolean;
                                savePath: string;
                                libraryId: string;
                                librarySeason: number;
                                seriesName: string;
                                category: string;
                                tags: string;
                                intervalMin: number;
                                maxPerCheck: number;
                                enabled: boolean;
                                checking: boolean;
                                queued: boolean;
                                needsSeed: boolean;
                                seenCount: number;
                                now: number;
                                meta: {
                                    homeUrl: string;
                                    cover: string;
                                    hasCover: boolean;
                                    title: string;
                                    bgmUrl: string;
                                    bgmId: string;
                                    airWeekday: string;
                                    episodes: string;
                                    startDate: string;
                                    officialSite: string;
                                    fetchedAt: number;
                                    error: string;
                                } & {
                                    [key: string]: unknown;
                                };
                            } & {
                                [key: string]: unknown;
                            };
                        };
                    };
                };
                /** @description 请求或业务参数无效 */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 资源不存在 */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 原始正文超过字节限制，连接可能被主动关闭 */
                413: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/updates/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description 写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。 */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "X-AniRSS-Poll"?: string;
                    Origin?: string;
                    "Sec-Fetch-Site"?: string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            latestVersion: string;
                            updateAvailable: boolean;
                            releaseUrl: string;
                        };
                    };
                };
                /** @description 未初始化、未登录、会话失效或认证失败 */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 来源、CSRF 或业务权限校验失败 */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 服务器内部错误 */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description Bad Gateway */
                502: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: string;
                            code: string;
                        } & {
                            [key: string]: unknown;
                        };
                    };
                };
                /** @description 服务或认证数据不可用 */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
                /** @description 其他兼容业务错误（保持 HTTP 状态与公开错误码） */
                default: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ApiError"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ApiError: {
            /** @description 公开错误信息；非白名单服务器异常隐藏内部详情 */
            error: string;
            /** @description 稳定业务错误码或通用 INTERNAL/ERROR */
            code: string;
            /** @description 限流时可能返回的等待秒数 */
            retryAfter?: number;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
