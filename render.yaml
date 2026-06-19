# Gofile Manager

Gofile API をブラウザから直接呼び出す、高速なファイル管理サイトです。React + Vite + Tailwind CSS で構築しています。

## 1. ローカルで動作確認する

Node.js 18以上が必要です。

```bash
npm install
npm run dev
```

ターミナルに表示される `http://localhost:5173` のようなURLをブラウザで開いてください。
画面が表示されたら、Gofileの「APIトークン」を入力して接続します（トークンは gofile.io にログイン後、プロフィールページで確認できます）。

問題なく動くことを確認できたら、本番ビルドも試しておくと安心です。

```bash
npm run build
npm run preview
```

## 2. GitHubにアップロードする

Renderはコードを「Gitリポジトリ」から取得してビルドする仕組みなので、まずGitHubにこのプロジェクトを置きます。

1. GitHub (https://github.com) でアカウントを作成（未取得の場合）
2. 右上の「+」→「New repository」で新しいリポジトリを作成（例: `gofile-manager`、Publicでも構いません）
3. このフォルダ内で以下を実行してプッシュします：

```bash
cd gofile-app
git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/【あなたのユーザー名】/gofile-manager.git
git push -u origin main
```

## 3. Renderでホストする（推奨：ダッシュボードから）

1. https://render.com にアクセスしてアカウント作成・ログイン（GitHubアカウントでログイン可能）
2. ダッシュボードの **New +** ボタン →  **Static Site** を選択
3. 先ほど作成したGitHubリポジトリを連携・選択
4. 設定項目を入力：
   - **Name**: 好きな名前（例: `gofile-manager`）
   - **Branch**: `main`
   - **Build Command**: `npm install && npm run build`
   - **Publish directory**: `dist`
5. **Create Static Site** をクリック
6. ビルドが完了すると `https://【Name】.onrender.com` でサイトが公開されます

以降は `main` ブランチに `git push` するたびに自動で再デプロイされます。

## 3'. Renderでホストする（Blueprintで一括設定）

このプロジェクトには `render.yaml` を同梱しているので、GitHubにプッシュしたあと
Renderダッシュボードの **New +** → **Blueprint** からこのリポジトリを選ぶと、
上記の設定（ビルドコマンドや公開ディレクトリ）が自動で読み込まれます。

## 注意点

- このアプリはブラウザから直接 `api.gofile.io` を呼び出します。サーバー側の処理は一切ないため、Renderの無料の **Static Site** で十分動作します（Web Serviceは不要です）。
- APIトークンはブラウザのメモリ上にのみ保持され、サイト側には保存されません。リロードすると再入力が必要です。
- Gofile APIはベータ版のため、将来的に仕様が変わる可能性があります。
