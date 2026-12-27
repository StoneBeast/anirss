// 由 npm run generate:api 生成，请勿手改。
// OpenAPI SHA-256: cb52d7b6f398dd356066cfa2e7e1d5155b561b67a570881b5f2bd11c6668b918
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
        post: {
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
                            username: string;
                            csrfToken: string;
                            sessionType: string;
                        };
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
        post: {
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
        post: {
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
                            pauseBypass: boolean;
                        };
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
        post: {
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
                            revoked: number;
                        };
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
        put: {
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
        post: {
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
                        };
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
        post: {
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
            };
        };
        put: {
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
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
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
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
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
        put: {
            parameters: {
                query?: never;
                header?: never;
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
            };
        };
        post?: never;
        delete: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
                header?: never;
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
                        "image/*": Blob;
                        "application/octet-stream": Blob;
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
            };
        };
        put?: never;
        post?: never;
        delete: {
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
                            cleared: number;
                        };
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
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
        post: {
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
        post: {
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
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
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
        delete: {
            parameters: {
                query?: never;
                header?: never;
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
        put: {
            parameters: {
                query?: never;
                header?: never;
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
            };
        };
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        delete: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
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
        put: {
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
                        "image/*": Blob;
                        "application/octet-stream": Blob;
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
        post: {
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
        post: {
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
        post: {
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
        post: {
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
        post: {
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
        post: {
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
        post: {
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
        post: {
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
        post: {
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
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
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
        put: {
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
                            libraryId: string;
                        };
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
        put: {
            parameters: {
                query?: never;
                header?: never;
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
            };
        };
        post?: never;
        delete: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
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
        put: {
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
        post: {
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
        put: {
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
        post: {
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
                            version: string;
                            webapi: string;
                            defaultSavePath: string;
                            baseUrl: string;
                        };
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
        post: {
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
                            url: string;
                            name: string;
                            feedTitle: string;
                            meta: {
                                [key: string]: unknown;
                            } | null;
                        };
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
                        [name: string]: unknown;
                    };
                    content?: never;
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
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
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
        put: {
            parameters: {
                query?: never;
                header?: never;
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
            };
        };
        post?: never;
        delete: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        put: {
            parameters: {
                query?: never;
                header?: never;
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
                            item: {
                                key: string;
                                skipped: boolean;
                                seen: boolean;
                            };
                        };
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
        post: {
            parameters: {
                query?: never;
                header?: never;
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
        post: {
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
                            latestVersion: string;
                            updateAvailable: boolean;
                            releaseUrl: string;
                        };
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
    schemas: never;
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
