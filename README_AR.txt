===========================================
طريقة رفع موقع ألعاب SL أونلاين (مجاناً)
===========================================

1) ارفع محتويات هذا المجلد (sl_games_online) إلى مستودع جديد (Repository) في GitHub.
   تأكد أن الملفات داخل المستودع مباشرة:
   - package.json
   - server.js
   - public/index.html
   - public/assets/ (الشعار وصور شخصيات كودنيمز)

2) ادخل موقع Render.com (أو Hostless.cloud) وسجّل بحساب GitHub:
   - اختر New -> Web Service
   - اربط المستودع اللي رفعته
   - Build Command: npm install
   - Start Command: node server.js
   - اختر الخطة المجانية (Free) بدون بطاقة بنكية

3) بعد دقيقة بيطلع لك رابط الموقع مثل:
   https://sl-games.onrender.com

4) أرسل الرابط هنا عشان أحطّه لك مباشرة داخل ملف games_bot.js
   فيصير أي عضو يكتب (مافيا) أو (كودنيمز) يوصله رابط الغرفة المباشر!

روابط الغرف المباشرة:
- كودنيمز: https://YOUR-URL/codenames?room=SL-1234&name=اسم_العضو
- مافيا:    https://YOUR-URL/mafia?room=SL-1234&name=اسم_العضو
