# Cloudflare・Googleログインの接続

Supabaseは使用しません。Cloudflare Workersが学習画面・認証処理を提供し、D1にユーザーと学習記録を保存します。認証はBetter AuthとGoogle OAuth。独自ドメインなしのworkers.devで利用できます。

既存GitHub Pagesは残します。Cookieを安全に使うため、ログイン後はCloudflare版の同じドメイン内で学習します。GitHub Pagesに残る端末記録はバックアップを書き出して移行先へ読み込めます。既存問題のID・内容と学習履歴を維持します。

## 初回接続

1. `npx wrangler login --device --browser=false --scopes account:read user:read workers:write workers_scripts:write d1:write --use-keyring` で利用するCloudflareアカウントを承認。Workerの公開には `workers_scripts:write` も必要。表示された確認用コードをCloudflareの認証ページに入力します。
2. `npx wrangler d1 create cytonote` でDBを作成。既存の同名DBがある場合は先に調査し、無断で置換しない。返されたIDを `cloudflare/wrangler.jsonc` の database_id に設定。
3. `npm run cloudflare:deploy` で初回公開。認証設定が揃うまではログインは準備中のまま。返された `https://cytonote.<account>.workers.dev` を同ファイルのAPP_ORIGINに設定。
4. Google Cloud ConsoleでOAuthクライアント（ウェブアプリケーション）を作成。リダイレクトURIは `https://cytonote.<account>.workers.dev/api/auth/callback/google`。同意画面・公開状態・テストユーザーを確認。必要なスコープはユーザー識別用（openid/email/profile）のみ。
5. 以下をWranglerの対話入力で登録。秘密値はチャット・公開JSON・Gitへ入れない。
   - `npx wrangler secret put BETTER_AUTH_SECRET --config cloudflare/wrangler.jsonc` （十分に長いランダム値）
   - `npx wrangler secret put GOOGLE_CLIENT_ID --config cloudflare/wrangler.jsonc`
   - `npx wrangler secret put GOOGLE_CLIENT_SECRET --config cloudflare/wrangler.jsonc`
6. `npx wrangler d1 migrations apply cytonote --remote --config cloudflare/wrangler.jsonc` を実行。
7. `npm run pages`、`npm run cloudflare:deploy` で公開。`dist/account-config.json` のcloudflareUrlにも実際のCloudflare originを設定し、GitHub Pagesから移動できるよう再ビルド・公開。

Googleの本番クライアント作成・Cloudflare承認が未完なら、本番ログインが完成したとは扱わないでください。

## ローカル確認

- `npm ci` → `npm run pages`：32テスト、ビルド。
- `npm run cloudflare:check`：Workerのパッケージ検証（公開しない）。
- テストは実際のローカルD1上で認証セッションを発行し、本人のみ参照・匿名拒否・偽造Cookie拒否・CSRF拒否・別ユーザー切替時の誤保存拒否・同時更新409・ログアウト後の拒否を確認。
- Googleログインの開始URLはテスト済みですが、Googleでの本人確認完了・本番での別端末復元は、実際の接続後に別途確認します。

## 本番確認と日次更新

A/Bの別アカウントで記録が分離すること、同じAの別端末で復元できること、通信断後の再送、競合時のバックアップ、旧GitHub版からのバックアップ移行を確認します。

日次の問題追加時も `npm run pages` の後、GitHub PagesとCloudflareの両方を公開してください。Cloudflare公開は `npm run cloudflare:deploy`。両方の `/questions.json` がローカルと一致するまで公開完了とは扱いません。未接続の間は従来のGitHub Pagesのみ更新します。

## 運用上の扱い

- D1のユーザーIDはサーバーで検証済みのセッションから取得。利用者が指定したIDを信用しません。
- CookieはHttpOnly・本番Secureで管理し、認証処理は同一origin。秘密値をフロントへ配りません。
- 記録の上限は送信データ1.5MB。古い版での上書きは409で拒否します。
- 端末に残る未送信記録・明示的競合解決時の退避コピーは本人IDで分離。共有端末ではログアウトし、必要なバックアップを確保した上でブラウザデータを消去してください。
- ログイン前の記録の追加は本人の操作時のみ。重複回答は追加せず、同じ問題のメモと中断演習はアカウント側を優先。
- アカウント削除は管理者が本人確認後にD1のuser行を削除すると、セッション・連携情報・学習記録も連動削除。端末バックアップは本人が削除します。
- 認証にGoogleのプロフィール情報・メール、D1にユーザー識別と学習記録、認証セッションを保存。患者情報は入力しないでください。
- Cloudflareの無料枠を超える利用や有料プランへの変更は別途判断し、自動では申し込みません。

参考：[D1](https://developers.cloudflare.com/d1/)、[Google認証](https://better-auth.com/docs/authentication/google)、[セッション管理](https://better-auth.com/docs/concepts/session-management)

## 接続状況（2026-12-01）

- Cloudflare Worker: https://cytonote.cyto-note.workers.dev （配置完了）
- D1作成・認証/学習記録の2マイグレーション適用済み。
- APP_ORIGIN設定済み。BETTER_AUTH_SECRETはCloudflareの秘密値として登録済み。
- Google Cloudは2段階認証未設定によりアクセスがブロックされている。本人の設定後にOAuthクライアントを準備する。
- GoogleのリダイレクトURI: `https://cytonote.cyto-note.workers.dev/api/auth/callback/google`
- GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRETは未登録。Googleログインはまだ未開通。
- 初回配置直後の公開HTTPS取得はTLS handshake failure。新規workers.devの反映後に公開JSONの一致を再確認する。
- GitHub Pagesのログイン先リンクは接続確認後に有効化する。
