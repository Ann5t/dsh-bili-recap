# ADR 0002：复用 DSH 的 DeepSeek 账号与内置 ASR

- 状态：已接受
- 日期：2026-12-15

## 背景

DSH 已配置当前 DeepSeek 账号，并内置了调用 `/v1/tools/asr` 的 `deepseek-asr` provider。让插件另存一套 DeepSeek API Key 会重复配置，也会增加密钥泄漏面。

## 决定

语音转写走 DSH 的 `deepseek-asr`，文本与视觉核验使用当前会话的 `deepseek-flash`，两者都复用当前 DeepSeek 账号。插件不保存独立的 DeepSeek 密钥；未登录或账号不可用时明确报错，不私自切到本地模型或其他服务商。

## 影响

- 用户不需要为插件再填一次 DeepSeek 凭据。
- ASR 费用计入当前 DeepSeek 账号；语音分片仍须满足每片 ≤120 秒、≤8 MiB。
- 若当前账号不能使用某种模型/ASR，插件会失败并说明原因。
