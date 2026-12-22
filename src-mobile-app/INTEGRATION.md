# Instructions for the AI integrating this app with the Shri Ram Clothing's website

Read `lib/main.dart` first. First inspect the existing backend and map these to its real models. All routes are HTTPS, require `Authorization: Bearer <admin key>`, and must reject anyone who is not admin. Never embed the key in the app.

| Route | Returns / accepts |
|---|---|
| GET /events?after=ID | `[{id:int, type, title, message}]`, id ascending; after=0 returns latest 50 |
| GET /stats | `{todaySales, onlineOrders, posSales, products}` |
| GET /orders | `[{id, customer, total, status, ...}]` |
| PATCH /orders/:id | `{status}` |
| GET /products, POST /products, PUT /products/:id | `{id, name, price, stock, code}` |
| POST /products/:id/image | multipart field `image`; validate type and size |
| GET /invoices | `[{id, customer, total, source, downloads, ...}]` |
| GET /invoices/:id/pdf | PDF bytes |
| GET /customers | `[{id, name, phone, orders, ...}]`; never return passwords or card data |
| GET /scan?code= | `{valid, type: invoice|order|product, data:{}}`; verify against the database |
| POST /devices | `{token}` (FCM device token) |

## Events to record
order.created, order status change, payment, POS sale, invoice created, invoice downloaded (by any customer), product added/updated, low stock, new customer, return/refund. Write them from one shared function so website and POS both use it.

## Alerts when the app is closed (required)
1. Create a Firebase project, add Android app `com.shriramclothing.shri_ram_clothing`.
2. Put `google-services.json` in `android/app/` and add the Google services Gradle plugin in setup.sh.
3. On every event, send FCM to saved tokens with `notification:{title,body}` and `android:{priority:"high", notification:{channel_id:"srk_alerts", sound:"chime"}}`.
4. Keep the service account key on the server only.

## Invoice codes
Print on each invoice a QR (or Code 128) holding the invoice ID or a random verification token. Do the same for orders and products.

## Also needed
Add pagination and search if lists are large. Test every route, the APK build, scanning and closed-app alerts on a real phone.
