# Tabulate

**[Open the live website](https://tabulate-receipts-dbao.danielb292749.chatgpt.site)** to try a sample or split your own receipt. Anyone can calculate a split. Sign in with ChatGPT to save receipts to your private receipt book.

Tabulate splits a receipt according to who shared each item. Start with **Dinner for two** on the overview and select **Review split**. Alex owes $19.50, Blair owes $58.50, and both shares add up to $78.00. **Compare splits** shows how each amount differs from an equal split. Select a person's name under **By person** to see the calculation.

## Run a development copy on GitHub

[Open Tabulate in GitHub Codespaces](https://codespaces.new/danielbao11/Tabulate?quickstart=1). Sign in and open or resume your codespace. The first launch installs the dependencies and starts Tabulate. If the app tab stays closed, open **Ports**, find **Tabulate (3000)**, and choose **Open in Browser**. Saved receipts stay in that codespace across stops and restarts. Use **Stop codespace** from [your codespaces](https://github.com/codespaces) when finished.

For a local Git clone, run `npm ci --prefix server` once in the project folder before opening Tabulate. The [packaged download](https://github.com/danielbao11/Tabulate/releases/latest) already includes these dependencies.

## Run the downloaded app

Unzip the whole project first. You need Node.js 20.19 or newer. On macOS, double-click **Open Tabulate.command** and leave its Terminal window open. On any supported platform, open a terminal in the extracted project folder, run **npm start**, and visit **http://127.0.0.1:3000**. Stop with Ctrl+C. The download includes the compiled interface, fonts, and server dependencies, so the demonstration works offline. The server listens on your own computer.

Save a receipt to put it in the receipt book. The default storage is a local file at **server/data/bills.json**. Changes survive a restart. Each downloaded copy keeps its own receipt book. The Mac launcher reuses a port for this project folder, so a browser draft also survives an ordinary relaunch in the same browser. Use **Save receipt** before closing.

For MongoDB, set **MONGODB_URI** to a database you control before starting the server. For example, with a local MongoDB already running:

```sh
MONGODB_URI=mongodb://127.0.0.1:27017/tabulate npm start
```

Visit **/api/health** for the active storage mode. When a MongoDB connection is explicitly requested, startup requires that connection. Existing receipts stay with the storage mode you used to save them.

## Walk through the app

- **Overview** opens a new receipt or three editable examples. The pizzeria includes a weighted item, and the market includes both taxable and untaxed items.
- **Edit receipt** lets you add people and items, set the payer, choose who shared each item, and adjust portions. The money inputs take line totals in US dollars. Enter the receipt's tax and tip directly, or choose percentage rules. The optional printed total includes tip. The live preview shows individual shares.
- **Review split** explains each person's items, tax, tip, and cent adjustments. Compare totals to an equal split, see who reimburses the payer, and copy or print a settlement. An incomplete receipt identifies what needs attention.
- **Saved receipts** lets you search, reopen, edit, duplicate, and delete receipts. Changes in one open window are version-checked before another window can overwrite them.

## Explain the code

The live website runs the same interface and imports the same calculation module as the local app. The hosted API in **host/worker.js** uses Cloudflare Workers and saves receipts in D1, scoped to the signed-in account. The Mac and Codespaces versions run Express and keep their own receipt books. For a class demo of the Express backend, use the Mac download or Codespaces.

**src/app.jsx** uses React components, state, and effects to manage the receipt book, navigation, saving, and asynchronous requests. **public/editor.js** handles form events and keeps an editable draft. Share buttons change item weights. The editor debounces preview requests and cancels outdated work. **public/settlement.js** renders the server's response, provides the individual explanations, and builds the reimbursement summary.

**server/index.js** defines the Express routes. POST **/api/calculate** validates a bill and calculates its split without saving it. GET and POST **/api/bills** list and create receipts. GET, PUT, and DELETE **/api/bills/:id** open, edit, and delete an individual receipt. Errors use HTTP status codes and a readable JSON error. You can import **demo/Tabulate.postman_collection.json** into Postman and send its example requests to a running app.

**server/calculate.js** works in integer cents. To split $10 equally three ways, the engine first assigns $3.33 to each person. It gives the remaining cent to the largest fractional remainder, using participant order to break a tie. The final shares are $3.34, $3.33, and $3.33. The same rule handles uneven portions. Tax uses taxable purchases, and the selected tip rule determines whether tax enters the tip base. The final check verifies the assignments, totals, and payer before producing reimbursements.

**server/store.js** persists bill inputs. The MongoDB adapter uses Mongoose schemas and atomic updates. The local adapter holds a shared file lock while saving, then replaces the bill file after writing a complete replacement. This keeps simultaneous saves from two app windows or launchers. The browser displays a save confirmation only after the server responds.

## Test or rebuild

Run **npm test** to check the calculation rules, 500 generated receipts, the API lifecycle, concurrent saves, and stale edits. To include the MongoDB integration check, set **TABULATE_TEST_MONGO** to a dedicated test database. All ordinary API tests use disposable temporary storage.

The included interface is ready to use. To modify **src/** and rebuild it, run **npm install** in the project directory, then **npm run build**. Edits to the native editor, settlement, or CSS in **public/** take effect on refresh. To reinstall backend dependencies, run **npm ci --prefix server**.

The project supports one payer and USD. The live talk is in **demo/Presentation.md**. The silent Gradescope walkthrough is a separate video deliverable.
