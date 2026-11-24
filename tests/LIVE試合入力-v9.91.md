# LIVE試合入力 v9.91

成績→LIVE入力で、予定表とは独立した試合日時と対戦相手を指定します。年・月・日・時・分はドロップダウンで、日本時間として保存します。日数は選択した年月に合わせて調整します。

対戦相手欄をタップすると、既存の試合に保存された相手名を重複除去して候補に表示します。入力すると部分一致で絞り込み、候補をタップすると入力できます。新しい相手名の直接入力も可能です。キーボードでは上下矢印で移動、Enterで選択、Escapeで閉じます。予定表の相手名は候補の元にしません。

「LIVE入力を開始 / 再開」→先攻・後攻選択で開始します。「保存済みの試合から再開」を開き、試合を選択してから同じボタンを押すと、既存のID・スコア・日時・相手を復元します。再開用の選択後に日時または相手名を編集すると、新規試合の入力に戻ります。終了済み試合の再開は確認を表示します。同じ日時・相手の新規作成も確認します。

新規試合は既存のFirestore `games/manual_{UUID}` に保存し、新しいコレクションは作りません。`eventDate` は選択日時のTimestamp、`opponent` は入力した名前、`eventName` は「試合」、`eventType` は「試合」、`eventId` は空文字、`entrySource` は `manual` です。予定表を更新・作成しません。試合開始時に保存し、以後の自動保存は開始時のメタデータを保持します。送信結果不明の再試行は同じIDを使い、保存されていれば再取得します。再開対象が削除されていた場合は再作成せず案内します。

新規試合の成績カード・観戦・LIVE見出し・再開候補には保存した日時と相手を表示します。手動入力試合の年度は日本時間の4月1日を境に判定します。過去の試合は既存IDを保持し、保存済みメタデータを優先、足りない値だけ既存予定から補います。一括補正は行いません。練習は従来どおり公式保存から分離します。

確認コマンド：

```
node tests/score.test.cjs
node --test --test-isolation=none tests/features.test.cjs tests/notices.test.cjs
node --test --test-isolation=none cloudflare/album/worker.test.mjs cloudflare/album/client.test.mjs cloudflare/album/fees.test.mjs cloudflare/album/places.test.mjs cloudflare/album/header-slides.test.mjs cloudflare/album/deploy-worker.test.mjs
node tests/live-entry.browser.cjs
node tests/places.browser.cjs
node tests/header-slides.browser.cjs
```

スコア196件、追加機能・連絡事項62件、Worker等104件を実行。新規のブラウザ検証は実HTML・埋め込みLIVEを使い、通信をすべて模擬処理へ置換します。候補の重複除去・絞り込み・タップ・キーボード・HTMLエスケープ、自由入力、うるう日、米国のブラウザでも日本時間保存、開始取消、保存応答不明から同一IDで再開、保存メタデータの分離、旧試合再開、削除済み試合、ログアウト後の遅い応答、履歴取得失敗・再試行、成績・観戦・年度境界、375px/390pxの幅を確認します。既存の地図・ヘッダーのブラウザ回帰も実行します。

画像25個・LIVE payload・下部4キャラクター・Firebase接続設定・既存Workerは維持します。Firestoreルールはリポジトリ外のため変更・検証していません。本番データへの試験書き込み、実アカウントによる新規試合保存と実機iPhone操作は未確認です。この変更にWorkerの更新は不要です。
