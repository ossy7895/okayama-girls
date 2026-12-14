# v9.98 Firestore共通通信のロングポーリング

## 症状と判断

ユーザー端末で予定・連絡・試合等の取得ができず、試合修正では `Failed to get document because the client is offline.` と表示された。Wi-Fiから4G／5Gへ切り替えても同じだった。一方、v9.97の通常HTTPによる一覧取得では戦績が表示されていた。

Firestore SDKの通信失敗を示す情報であり、端末そのもののインターネット切断や保存済みデータの削除を意味すると断定しない。SDKの継続通信とネットワーク環境の互換性を回避する目的で、公式のロングポーリング設定を使用する。具体的にどの端末設定・中継機器等が通信を妨げたかは未特定。

## 承認と変更

引き継ぎにはFirebase接続設定の無断変更禁止があるため、通信方式の切替について説明したうえで、2026-12-14のユーザーの「進めて」を受けて反映した。

```js
const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  experimentalAutoDetectLongPolling: false
});
```

- 初期化に使用するAPIをgetFirestoreからinitializeFirestoreへ変更。
- 使用中のFirebase JavaScript SDK 10.8.0は維持する。
- 競合する自動判別を無効にし、WebChannelをロングポーリングで使用する。
- 全機能が利用する同じdbを初期化するため、予定・連絡・名鑑・試合取得／保存・トランザクション等に共通して適用される。
- 接続先プロジェクト、HTTPSの標準ホスト、認証方式、アカウント・ロール、コレクション、セキュリティルール、秘密情報、保存済みデータは変更しない。
- v9.97の一覧先行取得・期限・再読込、既存のスコア・保存処理も維持する。
- 認証情報の再発行、課金プラン変更、Worker再デプロイは行わない。

公式説明：
https://firebase.google.com/docs/reference/js/firestore_.firestoresettings#firestoresettingsexperimentalforcelongpolling

この設定は、応答を保持・バッファリングする一部のプロキシ等との互換性問題を回避するためのもの。公式には通信性能への影響があり得ることも記載されている。原因となった環境を特定できたことや、すべての通信障害を解消できたことは意味しない。

## 検証

- 公式配信の実SDK 10.8.0を使い、ロングポーリング有効・自動判別無効・標準HTTPSホスト・同じFirestoreインスタンスの取得をChromiumで確認。ダミープロジェクトを使用し、Firestoreへの本番通信・認証・読取・書込は行っていない。
- `node --test --test-isolation=none tests/features.test.cjs tests/notices.test.cjs tests/stats-cache.test.cjs tests/game-revision.test.cjs tests/stats-loading.test.cjs`：107件通過。
- `node tests/score.test.cjs`：216件通過。
- `node tests/firestore-connection.browser.cjs`：共通の設定が初期化される前提で、プロフィール・連絡・予定・メンバー・戦績・既存試合の修正画面を実HTML＋模擬通信で確認。書き込みなし。
- 同一のアプリ候補で `game-revision.browser.cjs` と `stats-loading.browser.cjs` を確認。試合名修正・カスタム入力・一覧先行取得等への影響なし。
- 既存のブラウザ用SDKモック3ファイルにinitializeFirestoreを追加し、設定値を検証する。
- `node tests/header-slides.browser.cjs` と `node tests/places.browser.cjs`：同じ初期化を使うヘッダースライド・地図の既存画面も模擬通信で通過。地図の予定書き込みは模擬保存先のみ。
- LIVE payload、埋め込み画像28点、ナビゲーション・レイアウト、接続先設定・認証・ルール・Workerの保持を差分で確認する。

実機iPhoneでの接続復旧は未確認。模擬通信の通過を実際の通信障害の再現・本番での復旧確認とは扱わない。本番データへの試験操作は行わない。
