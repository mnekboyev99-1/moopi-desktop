// MOOPI Desktop: the MOOPI shell around the official Claude Code extension. Signs in to MOOPI (its own
// API, the same ways as the app), shows Bugun / Tasdiqlar / Fayllar as sidebar panels, opens Claude in the
// editor area at startup. Nothing here touches Claude's own sign-in or the Claude Code extension.
const vscode = require('vscode');
const platform = require('./platform');
const assistant = require('./assistant');
const watch = require('./watch');
const quick = require('./quick');
const memory = require('./memory');
const bridge = require('./bridge');
const morning = require('./morning');
const claudeAccountCheck = require('./claude-account');
const update = require('./update');
const install = require('./install');
const trust = require('./trust');
const settingsFile = require('./settings');
const net = require('./net');
const claudeModel = require('./model');
const start = require('./start');
const fs = require('fs');
const path = require('path');

const T = {
  uz: { signin: 'MOOPI hisobingiz bilan kiring', email: 'Email', code: '6 xonali kod', send_code: 'Kod yuborish', enter: 'Kirish',
        tg_hint: "@moopiai botida raqamingizni yuboring va kelgan 6 xonali kodni shu yerga yozing.", tg: 'Telegram orqali', mail: 'Email orqali',
        code_sent: 'Kod yuborildi. Kelmasa, Spam papkasini tekshiring.', failed: 'Kirib bo‘lmadi', empty: 'Hozircha bo‘sh',
        approve: 'Tasdiqlash', reject: 'Rad etish', open: 'Ochish', overdue: 'muddati o‘tgan', today_tasks: 'Bugungi ishlar',
        briefing: 'Ertalabki brifing', recent: 'Oxirgi suhbatlar', loading: 'Yuklanmoqda…', signed_out: 'Chiqdingiz', hello: 'Salom',
        claude: 'Claude bilan suhbat', no_claude: 'Claude Code kengaytmasi topilmadi.', signin_elsewhere: 'Kirish \u2014 "Bugun" panelida.',
        voice_ask: 'Claude javoblarini ovoz bilan o\u2018qib berilsinmi? (MOOPI ovozi, keyin Cmd/Ctrl+Alt+V bilan yoqib-o\u2018chirasiz)', yes: 'Ha', no: 'Yo\u2018q', voice_on: 'Ovozli javob yoqildi', voice_off: 'Ovozli javob o\u2018chirildi',
        tips: 'O\u2018ng tomonda yozasiz, chapda MOOPI ko\u2018rsatadi va bajaradi. Rasm yoki skrinshotni Claude maydoniga tortib tashlang. Fayllar bo\u2018limidagi yulduzcha faylni Claude\u2019ga beradi.', ok: 'Tushundim',
        uploaded: 'MOOPI\u2019ga yuklandi: {f}', uploaded_n: 'MOOPI\u2019ga {n} ta fayl yuklandi', uploading: 'MOOPI\u2019ga yuklanmoqda: {i} / {n}', upload_failed_f: 'MOOPI\u2019ga yuklab bo\u2018lmadi: {f}',
        not_kept: 'MOOPI\u2019ga yuklanmadi: {f} \u2014 bu turdagi faylni MOOPI saqlamaydi. Fayl kompyuteringizda turibdi.', and_more: ' va yana {n} ta',
        file_ready: 'Fayl Claude uchun tayyor: {m} \u2014 yozish maydoniga qo\u2018ying (Cmd+V / Ctrl+V).', go_claude: 'Claude\u2019ga o\u2018tish', file_failed: 'Faylni olib bo\u2018lmadi', approvals_waiting: '{n} ta tasdiq kutmoqda', open_approvals: 'Tasdiqlarni ochish',
        send_logs: 'Xatoni yuborish', logs_sent: 'Jurnal MOOPI\u2019ga yuborildi, rahmat.', logs_failed: 'Jurnalni yuborib bo\u2018lmadi', installing_claude: 'Claude Code o\u2018rnatilmoqda\u2026', claude_installed: 'Claude Code o\u2018rnatildi.' },
  ru: { signin: 'Войдите в аккаунт MOOPI', email: 'Email', code: '6-значный код', send_code: 'Отправить код', enter: 'Войти',
        tg_hint: 'Отправьте боту @moopiai свой номер и введите код.', tg: 'Через Telegram', mail: 'По email',
        code_sent: 'Код отправлен. Проверьте «Спам».', failed: 'Не удалось войти', empty: 'Пока пусто',
        approve: 'Одобрить', reject: 'Отклонить', open: 'Открыть', overdue: 'просрочено', today_tasks: 'Дела на сегодня',
        briefing: 'Утренний брифинг', recent: 'Недавние разговоры', loading: 'Загрузка…', signed_out: 'Вы вышли', hello: 'Привет',
        claude: 'Разговор с Claude', no_claude: 'Расширение Claude Code не найдено.', signin_elsewhere: '\u0412\u0445\u043e\u0434 \u2014 \u0432 \u043f\u0430\u043d\u0435\u043b\u0438 \u00ab\u0411\u0443\u0433\u0443\u043d\u00bb.',
        voice_ask: '\u041e\u0437\u0432\u0443\u0447\u0438\u0432\u0430\u0442\u044c \u043e\u0442\u0432\u0435\u0442\u044b Claude \u0433\u043e\u043b\u043e\u0441\u043e\u043c MOOPI? (\u043f\u043e\u0442\u043e\u043c Cmd/Ctrl+Alt+V)', yes: '\u0414\u0430', no: '\u041d\u0435\u0442', voice_on: '\u0413\u043e\u043b\u043e\u0441\u043e\u0432\u044b\u0435 \u043e\u0442\u0432\u0435\u0442\u044b \u0432\u043a\u043b\u044e\u0447\u0435\u043d\u044b', voice_off: '\u0413\u043e\u043b\u043e\u0441\u043e\u0432\u044b\u0435 \u043e\u0442\u0432\u0435\u0442\u044b \u0432\u044b\u043a\u043b\u044e\u0447\u0435\u043d\u044b',
        tips: '\u0421\u043f\u0440\u0430\u0432\u0430 \u043f\u0438\u0448\u0435\u0442\u0435, \u0441\u043b\u0435\u0432\u0430 MOOPI \u043f\u043e\u043a\u0430\u0437\u044b\u0432\u0430\u0435\u0442 \u0438 \u0434\u0435\u043b\u0430\u0435\u0442. \u041f\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0443 \u0432 \u043f\u043e\u043b\u0435 Claude. \u0417\u0432\u0451\u0437\u0434\u043e\u0447\u043a\u0430 \u0432 \u0424\u0430\u0439\u043b\u0430\u0445 \u043f\u0435\u0440\u0435\u0434\u0430\u0451\u0442 \u0444\u0430\u0439\u043b Claude.', ok: '\u041f\u043e\u043d\u044f\u0442\u043d\u043e',
        uploaded: '\u0417\u0430\u0433\u0440\u0443\u0436\u0435\u043d\u043e \u0432 MOOPI: {f}', uploaded_n: '\u0417\u0430\u0433\u0440\u0443\u0436\u0435\u043d\u043e \u0432 MOOPI \u0444\u0430\u0439\u043b\u043e\u0432: {n}', uploading: '\u0417\u0430\u0433\u0440\u0443\u0437\u043a\u0430 \u0432 MOOPI: {i} / {n}', upload_failed_f: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c \u0432 MOOPI: {f}',
        not_kept: '\u041d\u0435 \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043d\u043e \u0432 MOOPI: {f} \u2014 \u0444\u0430\u0439\u043b\u044b \u0442\u0430\u043a\u043e\u0433\u043e \u0442\u0438\u043f\u0430 MOOPI \u043d\u0435 \u0445\u0440\u0430\u043d\u0438\u0442. \u0424\u0430\u0439\u043b \u043e\u0441\u0442\u0430\u043b\u0441\u044f \u043d\u0430 \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u0435.', and_more: ' \u0438 \u0435\u0449\u0451 {n}',
        file_ready: '\u0424\u0430\u0439\u043b \u0433\u043e\u0442\u043e\u0432 \u0434\u043b\u044f Claude: {m} \u2014 \u0432\u0441\u0442\u0430\u0432\u044c\u0442\u0435 \u0432 \u043f\u043e\u043b\u0435 \u0432\u0432\u043e\u0434\u0430 (Cmd+V / Ctrl+V).', go_claude: '\u041f\u0435\u0440\u0435\u0439\u0442\u0438 \u043a Claude', file_failed: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043f\u043e\u043b\u0443\u0447\u0438\u0442\u044c \u0444\u0430\u0439\u043b', approvals_waiting: '{n} \u0437\u0430\u043f\u0440\u043e\u0441\u043e\u0432 \u0436\u0434\u0443\u0442 \u043e\u0434\u043e\u0431\u0440\u0435\u043d\u0438\u044f', open_approvals: '\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043e\u0434\u043e\u0431\u0440\u0435\u043d\u0438\u044f',
        send_logs: '\u041e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u044c \u043e\u0442\u0447\u0451\u0442 \u043e\u0431 \u043e\u0448\u0438\u0431\u043a\u0435', logs_sent: '\u0416\u0443\u0440\u043d\u0430\u043b \u043e\u0442\u043f\u0440\u0430\u0432\u043b\u0435\u043d \u0432 MOOPI, \u0441\u043f\u0430\u0441\u0438\u0431\u043e.', logs_failed: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u044c \u0436\u0443\u0440\u043d\u0430\u043b', installing_claude: '\u0423\u0441\u0442\u0430\u043d\u043e\u0432\u043a\u0430 Claude Code\u2026', claude_installed: 'Claude Code \u0443\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d.' },
};
Object.assign(T.uz, {
  logs_later: 'Internet yo\u2018q. Hisobot saqlab qo\u2018yildi \u2014 ulanish qaytganda o\u2018zi yuboriladi.',
  dictate_copied: "Matn nusxalandi \u2014 Claude maydoniga Ctrl+V bilan qo\u2018ying.", dictate_failed: 'Ovozni matnga aylantirib bo\u2018lmadi',
  dictate_unsupported: 'Gapirib yozish bu tizimda hozircha yo\u2018q', dictate_recording: 'Yozilmoqda\u2026 to\u2018xtatish uchun yana bosing',
  update_ready: 'MOOPI yangilandi ({v}). Qayta yuklash?', updating: 'Yangilanmoqda: {v}\u2026', updated: 'Yangilandi: {v} \u2014 qayta yuklang',
  claude_toggle: 'Claude panelini ochish yoki yopish',
  update_available: 'MOOPI\u2019ning yangi versiyasi bor: {v}.', update_now: 'Yangilash',
  dup_site: 'Kompyuterda MOOPI\u2019ning saytdan o\u2018rnatilgan eski nusxasi ham bor. Ikkita dastur kerak emas \u2014 eski nusxani o\u2018chiraymi?', dup_remove: 'O\u2018chirish',
  reload: 'Qayta yuklash', later: 'Keyinroq', up_to_date: 'MOOPI yangi ({v}).', update_failed: 'Yangilab bo\u2018lmadi', update_reloading: 'MOOPI {v} ga yangilandi \u2014 qayta yuklanmoqda\u2026',
  signed_in_google: 'Kirdingiz.', signin_failed: 'Kirib bo\u2018lmadi: {e}', launch_on: 'Kompyuter bilan ochilish yoqildi',
  launch_off: 'Kompyuter bilan ochilish o\u2018chirildi', hotkey_set: 'Tezkor tugma: {k}', hotkey_cleared: 'Tezkor tugma olib tashlandi',
  hotkey_bad: 'Tezkor tugma Ctrl+Alt+M ko\u2018rinishida bo\u2018lsin', workspace_opening: 'MOOPI ish papkasi ochilmoqda\u2026',
});
Object.assign(T.ru, {
  logs_later: '\u041d\u0435\u0442 \u0438\u043d\u0442\u0435\u0440\u043d\u0435\u0442\u0430. \u041e\u0442\u0447\u0451\u0442 \u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d \u2014 \u043e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u0441\u044f \u0441\u0430\u043c, \u043a\u043e\u0433\u0434\u0430 \u0441\u0432\u044f\u0437\u044c \u0432\u0435\u0440\u043d\u0451\u0442\u0441\u044f.',
  dictate_copied: '\u0422\u0435\u043a\u0441\u0442 \u0441\u043a\u043e\u043f\u0438\u0440\u043e\u0432\u0430\u043d \u2014 \u0432\u0441\u0442\u0430\u0432\u044c\u0442\u0435 \u0432 \u043f\u043e\u043b\u0435 Claude (Ctrl+V).', dictate_failed: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043f\u0440\u0435\u0432\u0440\u0430\u0442\u0438\u0442\u044c \u0440\u0435\u0447\u044c \u0432 \u0442\u0435\u043a\u0441\u0442',
  dictate_unsupported: '\u041d\u0430\u0434\u0438\u043a\u0442\u043e\u0432\u043a\u0430 \u0432 \u044d\u0442\u043e\u0439 \u0441\u0438\u0441\u0442\u0435\u043c\u0435 \u043f\u043e\u043a\u0430 \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u043d\u0430', dictate_recording: '\u0417\u0430\u043f\u0438\u0441\u044c\u2026 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u0435\u0449\u0451 \u0440\u0430\u0437, \u0447\u0442\u043e\u0431\u044b \u043e\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u044c',
  update_ready: 'MOOPI \u043e\u0431\u043d\u043e\u0432\u043b\u0451\u043d ({v}). \u041f\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c?', updating: '\u041e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0435: {v}\u2026', updated: '\u041e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u043e: {v} \u2014 \u043f\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u0435',
  claude_toggle: '\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u0438\u043b\u0438 \u0437\u0430\u043a\u0440\u044b\u0442\u044c \u043f\u0430\u043d\u0435\u043b\u044c Claude',
  update_available: '\u0414\u043e\u0441\u0442\u0443\u043f\u043d\u0430 \u043d\u043e\u0432\u0430\u044f \u0432\u0435\u0440\u0441\u0438\u044f MOOPI: {v}.', update_now: '\u041e\u0431\u043d\u043e\u0432\u0438\u0442\u044c',
  dup_site: '\u041d\u0430 \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u0435 \u0435\u0441\u0442\u044c \u0438 \u0441\u0442\u0430\u0440\u0430\u044f \u043a\u043e\u043f\u0438\u044f MOOPI, \u0443\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d\u043d\u0430\u044f \u0441 \u0441\u0430\u0439\u0442\u0430. \u0414\u0432\u0435 \u043f\u0440\u043e\u0433\u0440\u0430\u043c\u043c\u044b \u043d\u0435 \u043d\u0443\u0436\u043d\u044b \u2014 \u0443\u0434\u0430\u043b\u0438\u0442\u044c \u0441\u0442\u0430\u0440\u0443\u044e \u043a\u043e\u043f\u0438\u044e?', dup_remove: '\u0423\u0434\u0430\u043b\u0438\u0442\u044c',
  reload: '\u041f\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c', later: '\u041f\u043e\u0437\u0436\u0435', update_reloading: 'MOOPI обновлён до {v} \u2014 перезагрузка\u2026', up_to_date: 'MOOPI \u0430\u043a\u0442\u0443\u0430\u043b\u0435\u043d ({v}).', update_failed: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043e\u0431\u043d\u043e\u0432\u0438\u0442\u044c',
  signed_in_google: '\u0412\u044b \u0432\u043e\u0448\u043b\u0438.', signin_failed: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0432\u043e\u0439\u0442\u0438: {e}', launch_on: '\u0417\u0430\u043f\u0443\u0441\u043a \u0441 \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u043e\u043c \u0432\u043a\u043b\u044e\u0447\u0451\u043d',
  launch_off: '\u0417\u0430\u043f\u0443\u0441\u043a \u0441 \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u043e\u043c \u0432\u044b\u043a\u043b\u044e\u0447\u0435\u043d', hotkey_set: '\u0413\u043e\u0440\u044f\u0447\u0430\u044f \u043a\u043b\u0430\u0432\u0438\u0448\u0430: {k}', hotkey_cleared: '\u0413\u043e\u0440\u044f\u0447\u0430\u044f \u043a\u043b\u0430\u0432\u0438\u0448\u0430 \u0443\u0431\u0440\u0430\u043d\u0430',
  hotkey_bad: '\u0413\u043e\u0440\u044f\u0447\u0430\u044f \u043a\u043b\u0430\u0432\u0438\u0448\u0430 \u0432 \u0432\u0438\u0434\u0435 Ctrl+Alt+M', workspace_opening: '\u041e\u0442\u043a\u0440\u044b\u0432\u0430\u044e \u0440\u0430\u0431\u043e\u0447\u0443\u044e \u043f\u0430\u043f\u043a\u0443 MOOPI\u2026',
});
Object.assign(T.uz, {
  connect_offer: "Claude'ning telefon va veb ilovasida ham MOOPI (xotira, Telegram, fayllar) ishlasin desangiz, claude.ai'ni MOOPI'ga ulang: bitta oyna ochiladi, «Add» va «Davom etish» tugmalarini bosasiz.",
  connect_yes: 'Ulash', connect_failed: "Ulash havolasini ochib bo'lmadi: {e}",
  morning_need_ax: "Ertalabki brifingni Claude'ga yozdirishim uchun Mac klaviatura ruxsatini (Accessibility) so'raydi: ochilgan oynada MOOPI Desktop'ni yoqing.",
  open_settings: 'Sozlamalarni ochish',
});
Object.assign(T.ru, {
  connect_offer: 'Чтобы MOOPI (память, Telegram, файлы) работал и в приложении Claude на телефоне и в браузере, подключите claude.ai к MOOPI: откроется одно окно — нажмите «Add» и «Продолжить».',
  connect_yes: 'Подключить', connect_failed: 'Не удалось открыть ссылку подключения: {e}',
  morning_need_ax: 'Чтобы Claude писал утренний брифинг, Mac нужен доступ к клавиатуре (Accessibility): в открывшемся окне включите MOOPI Desktop.',
  open_settings: 'Открыть настройки',
});
Object.assign(T.uz, {
  as_ready: "Tayyorman. Gapiring yoki yozing.", as_listening: "Eshityapman — tugatgach ■ ni bosing", as_thinking: "Matnga aylantiryapman…",
  as_speaking: "Gapiryapman", as_tap_talk: "Gapirish (Ctrl+Alt+M)", as_tap_stop: "To'xtatish va yuborish", as_type: "Yoki shu yerga yozing…", as_send: "Yuborish",
  as_screen: "Ekrandan so‘ra", as_clip: "Nusxalaganimni ber", as_stop: "To‘xtat", as_new: "Yangi suhbat",
  as_no_brain: "Claude Code hali o‘rnatilmagan — yordamchi undan keyin ishlaydi.",
  as_image: "Rasm biriktirildi — endi savolingizni ayting yoki yozing",
  as_nothing_heard: "Hech narsa eshitilmadi — yana urinib ko‘ring", as_failed: "Javob bera olmadim. Claude’ga kirganmisiz? Yana urinib ko‘ring.",
  trust_title: "Hozir Claude bitta savol beradi", trust_go: "Tushunarli",
  trust_detail: "Savol inglizcha chiqadi: «Trust this folder in Claude Code?» — «Claude shu papkada ishlashiga ishonasizmi?»\n\nGap kompyuteringizdagi MOOPI papkasi haqida:\n{dir}\nUni MOOPI yaratgan: ichida fayllaringiz va MOOPI'ning Claude uchun sozlamalari turadi. Ishonsangiz, Claude har ochilganda shu sozlamalarni o'qiydi, ular kompyuteringizda buyruq ham ishga tushira oladi.\n\n• Trust folder — ishonaman, Claude ishlayveradi.\n• Don't trust — ishonmayman, Claude bu papkada ishlamaydi.",
  claude_ready: "Claude Code tayyor", claude_installing: "Claude Code o‘rnatilmoqda (150 MB)…", claude_missing: "Claude Code o‘rnatilmagan", claude_failed: "Claude Code o‘rnatilmadi — internetni tekshirib, qayta urinib ko‘ring",
  shot_cancelled: "Ekran rasmi olinmadi", voice_tail: " … davomi ekranda.",
  as_voice_away: "Ovoz xizmati hozir ishlamayapti \u2014 javob ekranda, yozib davom eting.",
  as_need_mic: "Mac mikrofonga ruxsat bermagan. Ochilgan oynada MOOPI Desktop (yoki VSCodium) ni yoqing va dasturni qayta oching.",
  as_need_screen: "Mac ekranni olishga ruxsat bermagan. Ochilgan oynada «Ekranni yozib olish» ro'yxatida MOOPI Desktop (yoki VSCodium) ni yoqing va dasturni qayta oching.",
  as_too_short: "Juda qisqa — tugmani bosib, gapirib bo'lgach yana bosing.", as_mic_starting: "Mikrofon yoqilmoqda…",
  as_cancel: "Bekor qilish", as_cancelled: "Yozuv bekor qilindi — hech narsa yuborilmadi.",
  as_big: "Katta oyna", as_ended: "Mikrofon yozuvi o'zi to'xtab qoldi — shu paytgacha aytganlaringiz yuborilmoqda.",
  as_piece_lost: "Uzun yozuvning bir qismi matnga aylanmadi — o'sha joy […] bilan belgilandi.",
  vc_title: "Ovozli suhbat", vc_start: "Boshlash", vc_stop: "To'xtatish", vc_quiet: "Ovozni to'xtatish",
  vc_idle: "Gapirish uchun «Boshlash»ni bosing", vc_idle_sub: "«To'xtatish»ni bosmaguningizcha yozaveradi — o'ylab, to'xtab gapirsangiz ham bo'ladi.",
  vc_starting_sub: "Bir lahza — «Eshityapman» chiqqach gapiring.", vc_rec: "Eshityapman", vc_rec_sub: "Gapirib bo'lgach «To'xtatish»ni bosing — o'shanda Claude'ga boradi.",
  vc_hearing: "Matnga aylantiryapman…", vc_hearing_sub: "Yubormoqchi bo'lmasangiz — «Bekor qilish».", vc_claude_sub: "Javob o'ngdagi Claude panelida ham yoziladi.",
  vc_speaking: "Javobni o'qiyapman", vc_speaking_sub: "gapirmoqchi bo'lsangiz «Boshlash»ni bosing", vc_you: "Siz aytdingiz", vc_answer: "Javob",
  vc_keys: "Probel — boshlash / to'xtatish · Esc — bekor qilish", vc_more: "To'liq ko'rsatish", vc_less: "Qisqartirish",
  as_not_taken: "Matn Claude’ga yetib bormadi. U nusxalangan: panelga bosib, Ctrl+V qiling.", as_claude_thinking: "Claude o‘ylayapti…", as_reading: "O‘qiyapman…", as_listening_short: "Eshityapman…", as_answered: "Javob Claude panelida",
  as_remove: "Olib tashlash", as_clip_empty: "Buferda hech narsa yo‘q — avval nusxalang", as_open_window: "Yordamchini ochish",
  as_usage: "Limit", as_replay: "Qayta eshitish", as_nothing: "Hali eshitadigan javob yo‘q.", as_usage_sent: "Claude limiti Claude panelida ochildi (5 soatlik va haftalik).", watch_pick: "Kuzatish", watch_reading: "MOOPI o'qiyapti: {f}", watch_failed: "O'qib bo'lmadi: {f}",
  quick_busy: "MOOPI hozir band — biroz kuting.", quick_done: "Tayyor: {f} — ochildi, tayyor/ papkasida.", quick_nothing: "Bajarildi.",
  quick_failed: "Bajarib bo'lmadi — yana urinib ko'ring.", briefing_title: "Ertalabki brifing", explorer_on: "Explorer menyusiga qo'shildi: «MOOPI'ga yuborish»",
  explorer_off: "Explorer menyusidan olib tashlandi", hotkey_taken: "Bu tugma band — boshqasini tanlang",
  as_need_ax: "Mac'ga klaviatura ruxsati kerak (Accessibility): ochilgan oynada MOOPI Desktop (yoki VSCodium) ni yoqing va qayta urinib ko'ring.",
  as_not_front: "Boshqa oyna oldinda edi — Claude'ga yuborilmadi. Matn nusxalandi: MOOPI oynasida Claude'ga qo'ying (Ctrl+V / Cmd+V).",
  quick_sent: "Topshiriq Claude paneliga yuborildi — natija tayyor/ papkasiga tushadi va o'zi ochiladi.",
  watch_ask: "Yangi fayl: {f} — MOOPI o'qib, nima muhimligini aytsinmi?", watch_yes: "Ha, o'qi",
  model_light: "Claude hozir {m} modelida ishlayapti — bu eng yengil model: hujjat, reja va tahlilda sifati pastroq. Kuchli modelga o'tish uchun «Model tanlash»ni bosing va Opus'ni (yoki Sonnet'ni) tanlang.",
  model_pick: "Model tanlash", model_stay: "Shu modelda qolaman", model_tip: "Claude paneli: {m}", model_tip_light: "Claude paneli eng yengil modelda: {m}. Almashtirish: panelda /model deb yozing.",
  as_model_sent: "Modellar ro'yxati Claude panelida ochildi — Opus'ni tanlang.",
  as_time_left: "Yana {s} soniya — keyin yozuv o'zi yuboriladi",
  as_limit: "Mikrofon {n} daqiqadan beri ochiq edi: yozuv to'xtatildi, aytganlaringiz Claude'ga yuborilmoqda. Davom etish uchun mikrofonni yana bosing.",
  dictate_limit: "Mikrofon {n} daqiqadan beri ochiq edi: yozuv to'xtatildi, aytganlaringiz matnga aylantirilmoqda.",
  memory_other_account: "Bu kompyuterdagi xotira papkasi oldingi akkauntniki, uni chetga olib bo'lmadi (ichidagi fayl boshqa dasturda ochiq). Ikki kishining yozuvlari aralashmasligi uchun xotira hozircha sinxronlanmayapti. MOOPI Desktop'ni yopib, qayta oching.",
});
Object.assign(T.ru, {
  as_ready: "Готов. Говорите или пишите.", as_listening: "Слушаю — когда закончите, нажмите ■", as_thinking: "Превращаю в текст…",
  as_speaking: "Говорю", as_tap_talk: "Говорить (Ctrl+Alt+M)", as_tap_stop: "Остановить и отправить", as_type: "Или напишите здесь…", as_send: "Отправить",
  as_screen: "Спросить по экрану", as_clip: "Дать скопированное", as_stop: "Стоп", as_new: "Новый разговор",
  as_no_brain: "Claude Code ещё не установлен — помощник заработает после него.",
  as_image: "Картинка приложена — теперь задайте вопрос",
  as_nothing_heard: "Ничего не услышал — попробуйте ещё", as_failed: "Не смог ответить. Вы вошли в Claude? Попробуйте ещё.",
  trust_title: "Сейчас Claude задаст один вопрос", trust_go: "Понятно",
  trust_detail: "Вопрос будет на английском: «Trust this folder in Claude Code?» — «Доверяете ли вы этой папке в Claude?»\n\nРечь о папке MOOPI на вашем компьютере:\n{dir}\nЕё создал MOOPI: в ней ваши файлы и настройки MOOPI для Claude. Если вы доверяете, Claude при каждом запуске читает эти настройки, и они могут запускать команды на вашем компьютере.\n\n• Trust folder — доверяю, Claude работает.\n• Don't trust — не доверяю, Claude в этой папке не работает.",
  claude_ready: "Claude Code готов", claude_installing: "Claude Code устанавливается (150 МБ)…", claude_missing: "Claude Code не установлен", claude_failed: "Claude Code не установился — проверьте интернет и повторите",
  shot_cancelled: "Снимок экрана не сделан", voice_tail: " … дальше на экране.",
  as_voice_away: "Голосовой сервис сейчас не работает \u2014 ответ на экране, продолжайте текстом.",
  as_need_mic: "Mac не дал доступ к микрофону. В открывшемся окне включите MOOPI Desktop (или VSCodium) и перезапустите программу.",
  as_need_screen: "Mac не дал доступ к записи экрана. В открывшемся окне в списке «Запись экрана» включите MOOPI Desktop (или VSCodium) и перезапустите программу.",
  as_too_short: "Слишком коротко — нажмите, скажите и нажмите ещё раз.", as_mic_starting: "Включаю микрофон…",
  as_cancel: "Отмена", as_cancelled: "Запись отменена — ничего не отправлено.",
  as_big: "Большое окно", as_ended: "Запись с микрофона остановилась сама — сказанное до этого отправляется.",
  as_piece_lost: "Часть длинной записи не превратилась в текст — это место отмечено […].",
  vc_title: "Голосовой разговор", vc_start: "Начать", vc_stop: "Остановить", vc_quiet: "Остановить голос",
  vc_idle: "Нажмите «Начать», чтобы говорить", vc_idle_sub: "Запись идёт, пока вы не нажмёте «Остановить» — можно думать и делать паузы.",
  vc_starting_sub: "Секунду — говорите, когда появится «Слушаю».", vc_rec: "Слушаю", vc_rec_sub: "Когда закончите, нажмите «Остановить» — тогда это уйдёт Claude.",
  vc_hearing: "Превращаю в текст…", vc_hearing_sub: "Не хотите отправлять — «Отмена».", vc_claude_sub: "Ответ появится и в панели Claude справа.",
  vc_speaking: "Читаю ответ", vc_speaking_sub: "чтобы сказать своё, нажмите «Начать»", vc_you: "Вы сказали", vc_answer: "Ответ",
  vc_keys: "Пробел — начать / остановить · Esc — отмена", vc_more: "Показать полностью", vc_less: "Свернуть",
  as_not_taken: "Текст не дошёл до Claude. Он скопирован: нажмите на панель и вставьте Ctrl+V.", as_claude_thinking: "Claude думает…", as_reading: "Читаю…", as_listening_short: "Слушаю…", as_answered: "Ответ в панели Claude",
  as_remove: "Убрать", as_clip_empty: "В буфере пусто — сначала скопируйте", as_open_window: "Открыть помощника",
  as_usage: "Лимит", as_replay: "Прослушать ещё раз", as_nothing: "Пока нечего прослушать.", as_usage_sent: "Лимит Claude открыт в панели Claude (5-часовой и недельный).", watch_pick: "Отслеживать", watch_reading: "MOOPI читает: {f}", watch_failed: "Не удалось прочитать: {f}",
  quick_busy: "MOOPI сейчас занят — подождите.", quick_done: "Готово: {f} — открыто, лежит в tayyor/.", quick_nothing: "Выполнено.",
  quick_failed: "Не удалось — попробуйте ещё.", briefing_title: "Утренний брифинг", explorer_on: "Добавлено в меню Explorer: «Отправить в MOOPI»",
  explorer_off: "Убрано из меню Explorer", hotkey_taken: "Эта клавиша занята — выберите другую",
  as_need_ax: "Mac нужен доступ к клавиатуре (Accessibility): в открывшемся окне включите MOOPI Desktop (или VSCodium) и попробуйте снова.",
  as_not_front: "Впереди было другое окно — в Claude не отправлено. Текст скопирован: вставьте его в Claude в окне MOOPI (Ctrl+V / Cmd+V).",
  quick_sent: "Задание отправлено в панель Claude — результат появится в tayyor/ и откроется сам.",
  watch_ask: "Новый файл: {f} — MOOPI прочитать и сказать главное?", watch_yes: "Да, прочитай",
  model_light: "Claude сейчас работает на модели {m} — это самая лёгкая модель: документы, планы и анализ у неё слабее. Чтобы перейти на сильную, нажмите «Выбрать модель» и выберите Opus (или Sonnet).",
  model_pick: "Выбрать модель", model_stay: "Останусь на этой", model_tip: "Панель Claude: {m}", model_tip_light: "Панель Claude работает на самой лёгкой модели: {m}. Сменить: напишите в панели /model.",
  as_model_sent: "Список моделей открыт в панели Claude — выберите Opus.",
  as_time_left: "Ещё {s} с — потом запись отправится сама",
  as_limit: "Микрофон был открыт {n} минут: запись остановлена, сказанное отправляется Claude. Чтобы продолжить, нажмите на микрофон ещё раз.",
  dictate_limit: "Микрофон был открыт {n} минут: запись остановлена, сказанное превращается в текст.",
  memory_other_account: "Папка памяти на этом компьютере — от прежнего аккаунта, и отложить её не удалось (файл из неё открыт в другой программе). Чтобы записи двух людей не смешались, память пока не синхронизируется. Закройте MOOPI Desktop и откройте снова.",
});
function lang() { return vscode.workspace.getConfiguration('moopi').get('language', 'uz') === 'ru' ? 'ru' : 'uz'; }
function t(key) { return (T[lang()] && T[lang()][key]) || T.uz[key] || key; }

/** MOOPI's API with the account's token kept in the editor's secret storage. */
class Api {
  constructor(context) { this.context = context; this.token = null; this.me = null; this.listeners = new Set(); }
  get base() { return vscode.workspace.getConfiguration('moopi').get('apiUrl', 'https://moopi.uz/api').replace(/\/$/, ''); }
  async load() { this.token = (await this.context.secrets.get('moopi.token')) || null; if (this.token) { try { this.me = await this.get('/auth/me'); } catch (e) { this.token = null; this.me = null; } } this.emit(); }
  onChange(fn) { this.listeners.add(fn); return { dispose: () => this.listeners.delete(fn) }; }
  emit() { for (const fn of this.listeners) { try { fn(); } catch (e) {} } }
  async request(method, p, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    const r = await fetch(this.base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) {}
    if (r.status === 401 && this.token) { await this.signOut(); }
    if (!r.ok) throw Object.assign(new Error((json && (json.detail || json.message)) || ('HTTP ' + r.status)), { status: r.status });
    return json;
  }
  get(p) { return this.request('GET', p); }
  post(p, body) { return this.request('POST', p, body || {}); }
  async signInWith(body) {
    // The same endpoints the MOOPI app uses: email code, Telegram code, or email + password.
    const p = body.method === 'telegram_code' ? '/auth/telegram/code' : body.method === 'email_code' ? '/auth/email/verify' : '/auth/login';
    const r = await this.request('POST', p, body.method === 'telegram_code' ? { code: body.code } : body.method === 'email_code' ? { email: body.email, code: body.code } : { email: body.email, password: body.password });
    const token = r && (r.token || r.access_token);
    if (!token) throw new Error(t('failed'));
    this.token = token; await this.context.secrets.store('moopi.token', token);
    this.me = await this.get('/auth/me'); this.emit();
  }
  async sendEmailCode(email) { await this.request('POST', '/auth/email/code', { email }); }
  async signOut() { this.token = null; this.me = null; await this.context.secrets.delete('moopi.token'); this.emit(); }
}

/** One sidebar panel: a webview that renders what the extension sends it. */
class Panel {
  constructor(id, api, context) { this.id = id; this.api = api; this.context = context; this.view = null; this.data = null; }
  resolveWebviewView(view) {
    this.view = view;
    const media = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    const css = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.css'));
    const js = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.js'));
    const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
    view.webview.html = `<!doctype html><html lang="${lang()}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.webview.cspSource}; script-src 'nonce-${nonce}'; img-src ${view.webview.cspSource} https:;">
<link rel="stylesheet" href="${css}"></head><body data-panel="${this.id}"><div id="root"></div><script nonce="${nonce}" src="${js}"></script></body></html>`;
    view.webview.onDidReceiveMessage((m) => this.onMessage(m));
    view.onDidChangeVisibility(() => { if (view.visible) this.refresh(); });
    this.refresh();
  }
  send(msg) { if (this.view) this.view.webview.postMessage(msg); }
  strings() { return T[lang()]; }
  async refresh() {
    if (!this.view) return;
    if (!this.api.token) { this.send({ kind: this.id === 'bugun' ? 'signin' : 'signinElsewhere', t: this.strings() }); return; }
    this.send({ kind: 'loading', t: this.strings() });
    try {
      this.data = await this.fetch();
      this.send({ kind: 'data', panel: this.id, data: this.data, me: this.api.me, t: this.strings() });
    } catch (e) {
      reportError(this.context, this.api, 'panel:' + this.id, e);
      this.send({ kind: 'error', message: String(e.message || e), t: this.strings() });
    }
  }
  async fetch() {
    if (this.id === 'bugun') return this.api.get('/today');
    if (this.id === 'tasdiqlar') return this.api.get('/approvals');
    if (this.id === 'fayllar') return this.api.get('/files');
    return null;
  }
  async onMessage(m) {
    try {
      if (m.kind === 'sendCode') { await this.api.sendEmailCode(m.email); this.send({ kind: 'codeSent', t: this.strings() }); }
      else if (m.kind === 'signIn') { await this.api.signInWith(m.body); }
      else if (m.kind === 'approve') { await this.api.post(`/approvals/${m.id}/approve`); await refreshAll(); }
      else if (m.kind === 'reject') { await this.api.post(`/approvals/${m.id}/reject`); await refreshAll(); }
      else if (m.kind === 'openFile') { const r = await this.api.get(`/files/${m.id}/link`); const url = r && (r.path ? this.api.base + r.path : (r.url || r.link)); if (url) await openOutside(url.startsWith('http') ? url : this.api.base.replace(/\/api$/, '') + url); }
      else if (m.kind === 'openClaude') { await openClaude(); }
      else if (m.kind === 'refresh') { await this.refresh(); }
      else if (m.kind === 'sendLogs') { await sendLogs(this.context, this.api, 'user', false); }
    } catch (e) {
      reportError(this.context, this.api, 'message:' + m.kind, e);
      this.send({ kind: 'error', message: String(e.message || e), t: this.strings() });
    }
  }
}

let panels = [];
async function refreshAll() { for (const p of panels) await p.refresh(); }

/** The MOOPI app (its web build, in desktop mode) in the editor area: the window IS the MOOPI app. The
 *  app hands its sign-in token over and asks for Claude through messages; nothing else crosses. */
let appPanel = null;
function appUrl() { return vscode.workspace.getConfiguration('moopi').get('appUrl', 'https://moopi.uz/app/').replace(/\/?$/, '/'); }
function openApp(context, api) {
  if (appPanel) { appPanel.reveal(vscode.ViewColumn.One, true); return appPanel; }
  const url = appUrl(), origin = new URL(url).origin;
  appPanel = vscode.window.createWebviewPanel('moopi.app', 'MOOPI', { viewColumn: vscode.ViewColumn.One, preserveFocus: false },
    { enableScripts: true, retainContextWhenHidden: true, enableForms: true });
  appPanel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'moopi.svg');
  const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
  appPanel.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>html,body{margin:0;height:100%;background:var(--vscode-editor-background,#061210);overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style></head>
<body><iframe id="app" src="${url}?desktop=1" allow="clipboard-read; clipboard-write; microphone" referrerpolicy="origin"></iframe>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const frame = document.getElementById('app'), home = ${JSON.stringify(url + '?desktop=1')};
// The app announces itself ('ready' / 'signedIn') after every load. A load with no announcement means the
// frame has wandered off to a page that is not the app (a sign-in provider, an error page): bring it back.
let watchdog = null;
frame.addEventListener('load', () => { clearTimeout(watchdog); watchdog = setTimeout(() => { frame.src = home; }, 8000); });
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  if (e.source !== frame.contentWindow) { // from MOOPI Desktop itself: for the frame
    if (d.reload) { frame.src = home; return; }
    if (d.goto) { frame.contentWindow.postMessage({ fromMoopiDesktop: true, moopi: 'goto', tab: d.goto }, ${JSON.stringify(origin)}); return; }
    if (d.fromMoopiDesktop) frame.contentWindow.postMessage(d, ${JSON.stringify(origin)});
    return;
  }
  if (e.origin !== ${JSON.stringify(origin)}) return;
  if (d.reload) { frame.src = home; return; }
  if (d.moopi) { clearTimeout(watchdog); vscode.postMessage(d); }
});
</script></body></html>`;
  appPanel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (m.moopi === 'ready') {
        // the app's own sign-in lives in its origin: a window signed in hands it over (moopi.uz since 0.9.5)
        if (api.token) pushToApp({ moopi: 'token', token: api.token });
        sendState(context, api); return;
      }
      if (m.moopi === 'getState') sendState(context, api);
      else if (m.moopi === 'openClaude') { await openClaude(); await assistant.focusPanel(); }
      else if (m.moopi === 'giveFile') await giveFile(context, api, m.id, m.name, m.drop === true);
      else if (m.moopi === 'open' && typeof m.url === 'string' && /^https:\/\//.test(m.url)) await openOutside(m.url);
      else if (m.moopi === 'googleSignIn') await openOutside(api.base + '/auth/google/start?desktop=true');
      else if (m.moopi === 'desktop') await desktopAction(context, api, String(m.action || ''), m.value);
      else if (m.moopi === 'theme') await applyTheme(context, String(m.value || ''));
      else if (m.moopi === 'signedIn' && m.token) {
        if (m.token !== api.token) { api.token = m.token; await context.secrets.store('moopi.token', m.token); try { api.me = await api.get('/auth/me'); } catch (e) {} api.emit(); }
      } else if (m.moopi === 'signedOut') { await api.signOut(); }
    } catch (e) { reportError(context, api, 'appMessage', e); }
  });
  appPanel.onDidDispose(() => { appPanel = null; });
  return appPanel;
}

/** An https address in the person's browser: through the system, so the editor's English question
 *  ("Do you want … to open the external website?") never comes up; the editor's own way only if that fails. */
async function openOutside(url) {
  try { await platform.openLink(url); }
  catch (e) { noteError('openLink', e); await vscode.env.openExternal(vscode.Uri.parse(url)); }
}

/** A MOOPI file handed to Claude: downloaded into the workspace (~/MOOPI/fayllar). Dragged over from the app
 *  onto Claude's panel ([drop], 0.9.11): its @-mention is pasted into Claude's input box, as the person's own
 *  Ctrl+V would, and they write the request after it. By the button, or when it could not be pasted: the
 *  mention is on the clipboard and a notice says so; text files are also opened so the panel attaches them. */
async function giveFile(context, api, id, name, drop) {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder || !api.token) { vscode.window.showWarningMessage(t('file_failed')); return; }
  const safe = String(name || ('fayl-' + id)).replace(/[\/\\:*?"<>|]+/g, '_').slice(-120);
  const dir = vscode.Uri.joinPath(folder.uri, 'fayllar'), target = vscode.Uri.joinPath(dir, safe);
  try {
    const r = await fetch(`${api.base}/files/${id}`, { headers: { Authorization: 'Bearer ' + api.token } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const bytes = new Uint8Array(await r.arrayBuffer());
    await vscode.workspace.fs.createDirectory(dir);
    const from = new Set(context.globalState.get('moopi.fromMoopi') || []); from.add(target.fsPath);
    await context.globalState.update('moopi.fromMoopi', [...from].slice(-500));
    await vscode.workspace.fs.writeFile(target, bytes);
    const mention = '@fayllar/' + safe;
    if (drop && await assistant.putInPanel(assistantContext(context, api), mention + ' ')) return;
    await vscode.env.clipboard.writeText(mention + ' ');
    if (/\.(txt|md|csv|json|html|xml|yaml|yml)$/i.test(safe)) {
      try { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(target), { preview: true, preserveFocus: true, viewColumn: vscode.ViewColumn.Beside }); } catch (e) {}
    }
    const pick = await vscode.window.showInformationMessage(t('file_ready').replace('{m}', mention), t('go_claude'));
    if (pick) await openClaude();
  } catch (e) {
    reportError(context, api, 'giveFile', e);
    vscode.window.showErrorMessage(t('file_failed') + ': ' + (e.message || e));
  }
}

/** Two folders of the workspace are MOOPI's: fayllar/ (what the user gives Claude) and tayyor/ (what Claude
 *  makes, by the CLAUDE.md rule). Every new or changed file there goes into MOOPI's Fayllar with the user's
 *  own sign-in (a plain upload, no model), so the phone and MOOPI's memory see the same files. Files that
 *  came down from MOOPI (giveFile) are left alone. A file saved again is a newer version of the same file:
 *  MOOPI is told which one it replaces, so Fayllar holds one of it and not one per save (0.9.13; before, a
 *  document went up 7 times and a presentation 8 times in four hours). A file of a type MOOPI does not keep
 *  stays on the computer: said once, not reported (0.9.15, tellNotKept). */
const SYNC_FOLDERS = ['fayllar', 'tayyor'];
const SYNC_MAX = 25 * 1024 * 1024;
/** Paths remembered as sent. Was 1000: a folder past that forgot its oldest files and sent them again. */
const SYNC_REMEMBER = 3000;
/** Files one look over the folders puts in line (was 51, the top level only, against the burst below). */
const SYNC_SWEEP = 300;
const pendingUploads = new Map();

/** One file to MOOPI, nothing shown; what became of it, as `got`: 'sent'; 'same' (unchanged since it went);
 *  'skip' (not a file, empty, too big, gone); 'not-kept' (MOOPI does not keep its type: 422); 'busy' (the
 *  server said "a little later": 429, or it is restarting: 502, 503, 504); 'away' (the connection); 'failed'
 *  (anything else, with `error`). What is remembered is read again just before it is written: two files go
 *  at a time, and the one that finished second must not write the first one out. */
async function sendFile(context, api, fsPath) {
  const name = path.basename(fsPath);
  try {
    const st = fs.statSync(fsPath);
    if (!st.isFile() || st.size === 0 || st.size > SYNC_MAX) return { got: 'skip' };
    // What is remembered of a path: when it was last sent and as which file of MOOPI's ({m, id}; before
    // 0.9.13 only the time, a number).
    const known = (context.globalState.get('moopi.uploaded') || {})[fsPath];
    const sentAt = known && typeof known === 'object' ? known.m : known;
    const earlier = known && typeof known === 'object' && Number.isInteger(known.id) ? known.id : null;
    if (sentAt === st.mtimeMs) return { got: 'same' };
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(fsPath)]), name);
    const r = await fetch(`${api.base}/files${earlier ? '?replaces=' + earlier : ''}`, { method: 'POST', headers: { Authorization: 'Bearer ' + api.token }, body: form });
    if (r.status === 422) {
      // MOOPI read the file and does not keep it: its type (an empty or oversized one never gets this far).
      // Nothing broke — the person is told once, calmly, and this version of the file is not offered again.
      const uploaded = context.globalState.get('moopi.uploaded') || {};
      uploaded[fsPath] = { m: st.mtimeMs, id: earlier, no: true };
      await context.globalState.update('moopi.uploaded', uploaded);
      console.log('[moopi] not kept by MOOPI: a ' + (path.extname(name).toLowerCase() || 'nameless') + ' file');
      return { got: 'not-kept', told: !!(known && typeof known === 'object' && known.no) };
    }
    if ([429, 502, 503, 504].includes(r.status)) return { got: 'busy', status: r.status };
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
    let id = null; try { id = (await r.json()).id; } catch (e) {}
    const uploaded = context.globalState.get('moopi.uploaded') || {};
    uploaded[fsPath] = { m: st.mtimeMs, id: Number.isInteger(id) ? id : earlier };
    const keys = Object.keys(uploaded); if (keys.length > SYNC_REMEMBER) for (const k of keys.slice(0, keys.length - SYNC_REMEMBER)) delete uploaded[k];
    await context.globalState.update('moopi.uploaded', uploaded);
    console.log('[moopi] uploaded', fsPath);
    return { got: 'sent' };
  } catch (e) {
    // Gone before it was looked at: it was somebody's temporary file, or it was renamed — its new name comes
    // by itself. Not an error, and nothing for the person to read (0.9.13).
    if (e && e.code === 'ENOENT') return { got: 'skip' };
    if (net.offline(e)) return { got: 'away', error: e };
    return { got: 'failed', error: e };
  }
}

/** The line the files go to MOOPI in (0.9.25). 01.01.2027, one person's Windows: about 160 photographs came
 *  into the folder while the window stood still for 20 seconds; each file had its own timer, and when the
 *  window woke all of them went out in the same second. MOOPI's door takes about 20 a second from one
 *  computer, 80 more at a push: 58 uploads were turned away ("HTTP 429"), and with them the window's own
 *  checks; the person got a notice for every file, 119 "yuklandi" and 58 "yuklab bo'lmadi", the owner three
 *  "Yangi xato", and the 58 stayed off MOOPI until a start looked over the folder again (28.12: the same,
 *  68 files, on the person's other computer). Now two go at a time, one after another; a "later" from the
 *  server or a lost connection puts the file back at the head of the line and the line waits, 2 s, then
 *  longer, up to a minute, for as long as the window is open; nothing of that is shown or reported. What
 *  the person hears is one notice when the line is empty: the file's name when it was one, how many when
 *  they were more, and the names of those that really failed. uploadToMoopi(path) resolves when that file
 *  is done with. */
const UPLOADS_AT_ONCE = 2;
const UPLOAD_WAIT_FIRST_MS = 2000, UPLOAD_WAIT_MOST_MS = 60000;
const uploads = { items: [], waiting: new Map(), flying: new Set(), wait: 0, resting: null, batch: null, bar: null };
function uploadToMoopi(context, api, fsPath) {
  return new Promise((resolve) => {
    const waiting = uploads.waiting.get(fsPath);
    if (waiting) { waiting.push(resolve); return; } // already in line: one upload for both
    uploads.waiting.set(fsPath, [resolve]);
    uploads.items.push(fsPath);
    if (!uploads.batch) uploads.batch = { total: 0, done: 0, sent: [], failed: [], reason: '' };
    uploads.batch.total += 1;
    pumpUploads(context, api);
  });
}
function pumpUploads(context, api) {
  while (uploads.flying.size < UPLOADS_AT_ONCE && !uploads.resting) {
    // A file already going is not sent twice at once: its newer save waits for it.
    const i = uploads.items.findIndex((p) => !uploads.flying.has(p));
    if (i < 0) break;
    const fsPath = uploads.items.splice(i, 1)[0];
    const done = uploads.waiting.get(fsPath) || []; uploads.waiting.delete(fsPath);
    uploads.flying.add(fsPath);
    uploadOne(context, api, fsPath).then((again) => {
      uploads.flying.delete(fsPath);
      if (again) {
        const later = uploads.waiting.get(fsPath);
        if (later) later.unshift(...done); // saved again meanwhile: already back in line
        else { uploads.items.unshift(fsPath); uploads.waiting.set(fsPath, done); }
        restUploads(context, api);
      } else {
        if (uploads.batch) uploads.batch.done += 1;
        if (!uploads.items.length && !uploads.flying.size && !uploads.resting) uploadsDone();
        for (const r of done) r();
      }
      pumpUploads(context, api);
    });
  }
  showUploading();
}
/** One file from the line: true when it is to be tried again. */
async function uploadOne(context, api, fsPath) {
  const name = path.basename(fsPath);
  let r;
  try { r = await sendFile(context, api, fsPath); } catch (e) { r = { got: 'failed', error: e }; }
  if (r.got === 'away') { noteError('upload', r.error); return true; }
  if (r.got === 'busy') {
    ownErrors.push(`${new Date().toISOString()} upload: busy: HTTP ${r.status}, tried again`); if (ownErrors.length > 100) ownErrors.shift();
    console.warn('[moopi] upload: HTTP ' + r.status + ', tried again');
    return true;
  }
  uploads.wait = 0;
  const b = uploads.batch;
  if (r.got === 'sent') { if (b) b.sent.push(name); }
  else if (r.got === 'not-kept') { if (!r.told) tellNotKept(name); }
  else if (r.got === 'failed') {
    if (b) { b.failed.push(name); if (!b.reason) b.reason = String((r.error && r.error.message) || r.error); }
    reportError(context, api, 'upload', r.error);
  }
  return false;
}
function restUploads(context, api) {
  if (uploads.resting) return;
  uploads.wait = Math.min(UPLOAD_WAIT_MOST_MS, uploads.wait ? uploads.wait * 2 : UPLOAD_WAIT_FIRST_MS);
  uploads.resting = setTimeout(() => { uploads.resting = null; pumpUploads(context, api); }, uploads.wait);
}
function showUploading() {
  const b = uploads.batch;
  if (!b || b.total < 4) return;
  try { if (uploads.bar) uploads.bar.dispose(); } catch (e) {}
  uploads.bar = vscode.window.setStatusBarMessage(t('uploading').replace('{i}', b.done).replace('{n}', b.total), 15000);
}
function uploadsDone() {
  const b = uploads.batch; uploads.batch = null;
  try { if (uploads.bar) uploads.bar.dispose(); } catch (e) {}
  uploads.bar = null;
  if (!b) return;
  const some = (names) => names.slice(0, 3).join(', ') + (names.length > 3 ? t('and_more').replace('{n}', names.length - 3) : '');
  if (b.sent.length) {
    const said = b.sent.length === 1 ? t('uploaded').replace('{f}', b.sent[0]) : t('uploaded_n').replace('{n}', b.sent.length);
    vscode.window.setStatusBarMessage(said, 6000);
    vscode.window.showInformationMessage(said);
  }
  if (b.failed.length) vscode.window.showWarningMessage(t('upload_failed_f').replace('{f}', some(b.failed)) + ' (' + b.reason + ')');
}
/** Files MOOPI does not keep (03.12.2026, one person, Windows: Claude copied four .html working files into
 *  tayyor/ beside the PDFs it had made from them; the server answered "this type is not supported" four
 *  times, the person got four "could not upload … HTTP 422 {…}" warnings and the owner a "Yangi xato" — and,
 *  nothing being remembered of a refusal, the same again at every start). A refusal is the server's answer,
 *  not a fault: one calm notice for however many files came together, once for each of them. */
const NOT_KEPT_WAIT_MS = 1500;
const notKept = { names: [], timer: null };
function tellNotKept(name) {
  notKept.names.push(name);
  clearTimeout(notKept.timer);
  notKept.timer = setTimeout(() => {
    const names = notKept.names.splice(0);
    const f = names.slice(0, 3).join(', ') + (names.length > 3 ? t('and_more').replace('{n}', names.length - 3) : '');
    vscode.window.showInformationMessage(t('not_kept').replace('{f}', f));
  }, NOT_KEPT_WAIT_MS);
}
/** Temporary names never go to MOOPI. Claude Code writes a file as "<name>.tmp.<process>.<letters>" and then
 *  renames it: 2.5 s later that name is gone, and each file Claude made in tayyor/ gave the person a "could
 *  not upload" notice and the owner a "Yangi xato" (28.11.2026). */
function temporaryName(name) {
  return name.startsWith('.') || name.startsWith('~$') || /\.(tmp|part|crdownload|swp)$/i.test(name) || /\.tmp\.\d+\.[0-9a-f]+$/i.test(name);
}
function wantsSync(context, fsPath) {
  const name = path.basename(fsPath);
  if (temporaryName(name)) return false;
  const from = new Set(context.globalState.get('moopi.fromMoopi') || []);
  return !from.has(fsPath);
}
function scheduleUpload(context, api, fsPath) {
  if (!api.token || !wantsSync(context, fsPath)) return;
  clearTimeout(pendingUploads.get(fsPath));
  pendingUploads.set(fsPath, setTimeout(() => { pendingUploads.delete(fsPath); uploadToMoopi(context, api, fsPath); }, 2500));
}
/** What a look over the folders puts in line: the files in them and in their folders (the watcher follows
 *  both; the look went over the top level only), new or changed since they went, at most SYNC_SWEEP at
 *  once — the rest at the next look. Those turned away before 0.9.25 go up this way. */
function filesToSend(context, root) {
  const uploaded = context.globalState.get('moopi.uploaded') || {};
  const out = [];
  const walk = (dir, depth) => {
    let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of entries) {
      if (out.length >= SYNC_SWEEP) return;
      if (temporaryName(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (depth < 4) walk(p, depth + 1); continue; }
      if (!d.isFile() || !wantsSync(context, p)) continue;
      let st; try { st = fs.statSync(p); } catch (e) { continue; }
      if (st.size === 0 || st.size > SYNC_MAX) continue;
      const known = uploaded[p], sentAt = known && typeof known === 'object' ? known.m : known;
      if (sentAt !== st.mtimeMs) out.push(p);
    }
  };
  for (const sub of SYNC_FOLDERS) walk(path.join(root, sub), 1);
  return out;
}
function startSync(context, api) {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) return;
  for (const sub of SYNC_FOLDERS) {
    const dir = vscode.Uri.joinPath(folder.uri, sub);
    vscode.workspace.fs.createDirectory(dir).then(() => {}, () => {});
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, sub + '/**'));
    watcher.onDidCreate((u) => scheduleUpload(context, api, u.fsPath));
    watcher.onDidChange((u) => scheduleUpload(context, api, u.fsPath));
    context.subscriptions.push(watcher);
  }
  // What appeared while the window was closed, and what was turned away before.
  const sweep = () => {
    if (!api.token) return;
    for (const p of filesToSend(context, folder.uri.fsPath)) scheduleUpload(context, api, p);
  };
  setTimeout(sweep, 20000);
  context.subscriptions.push(api.onChange(() => { if (api.token) setTimeout(sweep, 5000); }));
}

/** Claude's answers read aloud: the extension follows Claude Code's own transcript of this workspace
 *  (~/.claude/projects/<folder>/*.jsonl, written by the unmodified binary) and reads each new answer with the
 *  bar's one voice (assistant.speak: MOOPI's voice, the user's chosen one, a small API cost). */
const voice = { on: false, offsets: new Map(), watcher: null, started: 0 };
function transcriptDir() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) return null;
  const key = folder.uri.fsPath.replace(/[^A-Za-z0-9]/g, '-');
  return path.join(require('os').homedir(), '.claude', 'projects', key);
}
function readNewLines(file) {
  let st; try { st = fs.statSync(file); } catch (e) { return []; }
  const from = voice.offsets.has(file) ? voice.offsets.get(file) : (st.mtimeMs < voice.started ? st.size : 0);
  if (st.size <= from) { voice.offsets.set(file, st.size); return []; }
  const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(st.size - from);
  fs.readSync(fd, buf, 0, buf.length, from); fs.closeSync(fd);
  const text = buf.toString('utf8'); const cut = text.lastIndexOf('\n');
  voice.offsets.set(file, from + Buffer.byteLength(text.slice(0, cut + 1)));
  return text.slice(0, cut).split('\n').filter(Boolean);
}
/** The turns in new transcript lines; one written before [since] (this window's start) is marked old: it is
 *  shown, never read aloud (0.9.25). One person, 28.12.2026: at every start of the window, answers of the 24th
 *  and the 27th were read again. Claude's panel, resuming a conversation, writes it into a new transcript file
 *  with each turn's own time; a file new to this window is read from its start, so the old answers came as new.
 *  A turn without its time is taken as new, as before. */
function turnsIn(lines, since) {
  const out = [];
  for (const line of lines) {
    const t = parseTurn(line); if (!t) continue;
    if (Date.parse(t.at) < since) t.old = true; // NaN (no time) is never less
    out.push(t);
  }
  return out;
}
function answersIn(lines) {
  const out = [];
  for (const line of lines) {
    let d; try { d = JSON.parse(line); } catch (e) { continue; }
    if (d.type !== 'assistant' || d.isSidechain) continue;
    const c = d.message && d.message.content;
    if (!Array.isArray(c)) continue;
    const text = c.filter((b) => b && b.type === 'text' && b.text).map((b) => b.text).join('\n').trim();
    if (text.length > 1) out.push(text);
  }
  return out;
}
/** New lines of the panel's transcript: the model that answered, the bar's view, and each new answer read aloud. */
function heard(context, api, lines) {
  const ctx = assistantContext(context, api);
  const served = claudeModel.lastModel(lines);
  if (served) noteModel(context, api, served);
  for (const turn of turnsIn(lines, voice.started)) {
    const spoken = assistant.onTranscript(ctx, turn);
    if (turn.role === 'assistant' && !turn.old && !spoken && voice.on) speak(context, api, turn.text);
  }
}
function startVoiceWatch(context, api) {
  const dir = transcriptDir(); if (!dir || voice.watcher) return;
  voice.started = Date.now();
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
  try {
    voice.watcher = fs.watch(dir, (ev, name) => {
      if (!name || !name.endsWith('.jsonl')) return;
      syncTranscript(context, api, path.join(dir, name));
      heard(context, api, readNewLines(path.join(dir, name)));
    });
    context.subscriptions.push({ dispose: () => { try { voice.watcher.close(); } catch (e) {} } });
  } catch (e) { noteError('voiceWatch', e); }
}
function stripForSpeech(text) {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>|]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 1500);
}
function speak(context, api, text) {
  if (!voice.on || !api.token) return;
  if (context.globalState.get('moopi.voiceAway') !== false && vscode.window.state.focused) return; // reading it themselves
  let say = stripForSpeech(text); if (say.length < 2) return;
  if (context.globalState.get('moopi.voiceShort') !== false && say.length > 520) {
    const cut = say.slice(0, 520); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    say = (end > 200 ? cut.slice(0, end + 1) : cut) + t('voice_tail');
  }
  // The bar's one voice: after the reading before it, never beside it; its Stop and "Qayta eshitish" cut this too.
  // The voice service away is said there, at most every half hour — the answer is on the screen.
  assistant.speak(assistantContext(context, api), say, false, true);
}
function setVoice(context, on) {
  voice.on = on; context.globalState.update('moopi.voice', on);
  if (voice.api) sendState(context, voice.api);
  if (!on) assistant.stopSpeaking();
  vscode.window.setStatusBarMessage(t(on ? 'voice_on' : 'voice_off'), 4000);
  vscode.window.showInformationMessage(t(on ? 'voice_on' : 'voice_off'));
}

/** Which model Claude's panel answers with (model.js): shown in the status bar beside "Claude"; while it is
 *  the lightest one, said once a day with a button to Claude's own model list. MOOPI Desktop never sets it. */
const modelState = { served: '', selected: '', last: '', bar: null, looked: false };
function modelNow() { return claudeModel.current(modelState); }
function showModel() {
  const bar = modelState.bar; if (!bar) return;
  const { name, light } = modelNow();
  bar.text = (light ? '$(warning) ' : '$(comment-discussion) ') + 'Claude' + (name ? ' · ' + name : '');
  bar.tooltip = name ? t(light ? 'model_tip_light' : 'model_tip').replace('{m}', name) + '\n' + t('claude_toggle') : t('claude_toggle');
  bar.backgroundColor = light ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
}
async function warnLightModel(context, api) {
  const { name, light } = modelNow();
  if (!claudeModel.shouldWarn({ light, warnedAt: context.globalState.get('moopi.modelWarnedAt'), off: context.globalState.get('moopi.modelWarnOff') })) return;
  await context.globalState.update('moopi.modelWarnedAt', Date.now());
  const pick = await vscode.window.showWarningMessage(t('model_light').replace('{m}', name), t('model_pick'), t('model_stay'));
  if (pick === t('model_pick')) {
    await assistant.slash(assistantContext(context, api), '/model', 'as_model_sent');
    // The person is choosing now: the bar follows the choice without waiting for the next answer.
    for (const ms of [8000, 20000, 45000, 90000]) setTimeout(() => lookAtModel(context, api), ms);
  } else if (pick === t('model_stay')) await context.globalState.update('moopi.modelWarnOff', true);
}
/** An answer came, written by [model]. */
function noteModel(context, api, model) {
  if (model === modelState.served) return;
  modelState.served = model;
  // A stronger model answering again: the person may be reminded anew should the light one come back.
  if (!claudeModel.isLight(model) && context.globalState.get('moopi.modelWarnOff')) context.globalState.update('moopi.modelWarnOff', undefined);
  showModel(); sendState(context, api);
  pingedAt = 0; ping(context, api).catch(() => {}); // the owner's Platforma shows which model each installation is on
  warnLightModel(context, api).catch((e) => noteError('model', e));
}
/** At start, and when the window comes to the front: the model chosen for new conversations, and the one that
 *  answered last in the newest conversation of ~/MOOPI. */
function lookAtModel(context, api) {
  try {
    const selected = claudeModel.selectedModel();
    // A new choice in Claude's own list: what answered before it says nothing about the next answer.
    if (selected !== modelState.selected) { if (modelState.looked) modelState.served = ''; modelState.selected = selected; }
    modelState.looked = true;
    const dir = transcriptDir();
    if (dir && !modelState.last) {
      let newest = null;
      for (const n of fs.readdirSync(dir)) {
        if (!n.endsWith('.jsonl')) continue;
        const at = fs.statSync(path.join(dir, n)).mtimeMs;
        if (!newest || at > newest.at) newest = { file: path.join(dir, n), at };
      }
      if (newest) modelState.last = claudeModel.lastModel(tailOf(newest.file, 512 * 1024).split('\n'));
    }
  } catch (e) { /* no transcripts yet, or no settings file: nothing to show */ }
  showModel();
  if (claudeIsReady()) warnLightModel(context, api).catch((e) => noteError('model', e));
}

/** A notification of the operating system (the window may be behind others). */
function osNotify(title, body) {
  const cp = require('child_process');
  try {
    if (process.platform === 'darwin') {
      cp.execFile('osascript', ['-e', `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`], () => {});
    } else if (process.platform === 'win32') {
      const ps = `[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; $t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); $n = $t.GetElementsByTagName('text'); $n.Item(0).AppendChild($t.CreateTextNode(${JSON.stringify(title)})) > $null; $n.Item(1).AppendChild($t.CreateTextNode(${JSON.stringify(body)})) > $null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('MOOPI Desktop').Show([Windows.UI.Notifications.ToastNotification]::new($t))`;
      cp.execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], () => {});
    } else {
      cp.execFile('notify-send', [title, body], () => {});
    }
  } catch (e) {}
}

/** New approvals and MOOPI notifications, checked every minute: a message in the window and one of the
 *  operating system, so the owner knows without opening MOOPI. */
let watchTimer = null;
async function watchMoopi(context, api) {
  if (!api.token) return;
  try {
    const approvals = await api.get('/approvals');
    const pending = (approvals || []).filter((a) => a.status === 'pending').map((a) => a.id);
    const seen = new Set(context.globalState.get('moopi.seenApprovals') || []);
    const fresh = pending.filter((id) => !seen.has(id));
    if (fresh.length && seen.size) { // not on the very first look
      const text = t('approvals_waiting').replace('{n}', String(pending.length));
      osNotify('MOOPI', text);
      vscode.window.showInformationMessage(text, t('open_approvals')).then((pick) => { if (pick && appPanel) { appPanel.reveal(); appPanel.webview.postMessage({ goto: 'approvals' }); } });
    }
    await context.globalState.update('moopi.seenApprovals', pending.slice(0, 500));
    const notes = await api.get('/notifications');
    const unread = (notes || []).filter((n) => !n.read);
    const lastNote = context.globalState.get('moopi.lastNotification') || 0;
    const newest = unread.filter((n) => n.id > lastNote);
    if (newest.length && lastNote) {
      const n = newest[newest.length - 1];
      osNotify('MOOPI', String(n.text || '').slice(0, 160));
      vscode.window.showInformationMessage(String(n.text || '').slice(0, 200));
    }
    if (unread.length || notes && notes.length) await context.globalState.update('moopi.lastNotification', Math.max(lastNote, ...(notes || []).map((n) => n.id || 0)));
  } catch (e) { noteError('watchMoopi', e); }
}

/** The window's shape: no IDE chrome, the MOOPI app in the middle, Claude Code's panel on the right. */
const LAYOUT = {
  'workbench.colorTheme': 'MOOPI Dark',
  'workbench.preferredDarkColorTheme': 'MOOPI Dark',
  'workbench.preferredLightColorTheme': 'MOOPI Light',
  'window.title': 'MOOPI Desktop',
  'window.commandCenter': false,
  'window.menuBarVisibility': 'compact',
  'workbench.activityBar.location': 'hidden',
  'workbench.statusBar.visible': true,
  'workbench.editor.showTabs': 'none',
  'workbench.editor.editorActionsLocation': 'hidden',
  'workbench.layoutControl.enabled': false,
  'workbench.navigationControl.enabled': false,
  'workbench.startupEditor': 'none',
  'workbench.tips.enabled': false,
  'workbench.secondarySideBar.defaultVisibility': 'hidden', // Claude's panel opens when it is wanted, never as an empty column
  'breadcrumbs.enabled': false,
  'extensions.ignoreRecommendations': true,
  'security.workspace.trust.enabled': false,
  'git.enabled': false,
  'claudeCode.preferredLocation': 'sidebar',
  'claudeCode.hideOnboarding': true,
  'claudeCode.continueAfterReload': true,
  // Focus view: only the person's messages and Claude's answers; tool calls fold away (one click to see).
  'claudeCode.focusView': true,
  'claudeCode.spinnerVerbs': { mode: 'replace', verbs: ["O'ylayapman", "Qarab chiqyapman", "Tayyorlayapman", "Tekshiryapman", "Yozyapman"] },
};
let ownSettings = null;
function settings(context) {
  return ownSettings = ownSettings || settingsFile.make({ vscode, keepCopy: (text) => {
    fs.mkdirSync(context.globalStorageUri.fsPath, { recursive: true });
    fs.writeFileSync(path.join(context.globalStorageUri.fsPath, `settings-unsaved-${Date.now()}.json`), text);
  }, note: (line) => { ownErrors.push(`${new Date().toISOString()} settings: ${line}`); } }); // for the log report only: it is being put right
}
/** Once; and where the first time left some unwritten (the file was stuck, settings.js), those that are missing. */
async function applyLayout(context) {
  // First, at every start: a copy left unsaved by an earlier run goes, also when there is nothing to write now — the
  // theme is chosen later, and VS Code has put that copy behind the app by then.
  await settings(context).free().catch((e) => noteError('settings', e));
  const first = context.globalState.get('moopi.layout') !== 5;
  if (!first && context.globalState.get('moopi.layoutWhole')) return;
  const ofClaude = (key) => key.startsWith('claudeCode.'); // not known to the window until Claude Code is installed
  const unset = (key) => (vscode.workspace.getConfiguration().inspect(key) || {}).globalValue === undefined;
  const failed = await settings(context).write(Object.entries(LAYOUT).filter(([key]) => first || (!ofClaude(key) && unset(key))));
  await context.globalState.update('moopi.layout', 5);
  const missed = failed.find((f) => !f.unknown);
  if (missed) noteError('layout', missed.error); else await context.globalState.update('moopi.layoutWhole', true);
  await applyTheme(context, context.globalState.get('moopi.theme') || 'dark');
}
/** The starter (the package's built-in piece) has just installed this extension and is about to reload the window:
 *  nothing is begun under it. If the reload does not come, the start goes on. */
async function starterDone() {
  for (let i = 0; i < 40 && process.env.MOOPI_STARTER === 'installing'; i++) await new Promise((r) => setTimeout(r, 500));
}
/** The app's Sozlamalar → Mavzu, for the whole window: Claude's panel, the bar, the frame. 'system' follows the
 *  computer (MOOPI Light by day, MOOPI Dark by night). */
async function applyTheme(context, mode) {
  mode = ['light', 'dark', 'system'].includes(mode) ? mode : 'dark';
  await context.globalState.update('moopi.theme', mode);
  const failed = await settings(context).write(mode === 'system' ? [['window.autoDetectColorScheme', true]]
    : [['window.autoDetectColorScheme', false], ['workbench.colorTheme', mode === 'light' ? 'MOOPI Light' : 'MOOPI Dark']]);
  if (failed.length) noteError(failed[0].busy ? 'theme: the file is open' : 'theme', failed[0].error); // never silently
}

/** Logs of this window: the extension host's folder (ours and Claude Code's output) and the main logs. */
const LOGS_URL = 'https://moopi.uz/api/desktop/logs'; // sessions.moopi.uz until 0.9.5 (07.11.2026: wound down into moopi.uz)
const ownErrors = [];
let logsSentAt = 0, logsSendCount = 0;
/** Voice work: reading aloud, the assistant's voice, listening, dictation. */
const VOICE_WORK = new Set(['speak', 'say', 'listen', 'talk', 'dictate']);
const quietVoice = (where, e) => VOICE_WORK.has(where) && net.voiceAway(e);
function noteError(where, e) {
  // The connection being away (a laptop waking from sleep, Wi-Fi dropping) is not an error of ours: it is
  // written in this window's list — it goes with the next report — and nothing is sent for it (net.js).
  // Neither is the window being closed while something still waited (net.closing).
  // Nor the server saying the voice service is away (net.voiceAway): it tells the owner itself.
  // Nor the server's door saying "too many at once, a little later" (net.busy, HTTP 429): the call goes
  // through on its next turn (0.9.25).
  const away = net.offline(e), gone = !away && net.closing(e), mute = !away && !gone && quietVoice(where, e);
  const full = !away && !gone && !mute && net.busy(e);
  const line = `${new Date().toISOString()} ${where}: ${away ? 'offline: ' + net.describe(e) : gone ? 'closing: ' + net.describe(e) : mute ? 'voice away: ' + net.describe(e) : full ? 'busy: ' + net.describe(e) : String((e && e.stack) || e).slice(0, 800)}`;
  ownErrors.push(line); if (ownErrors.length > 100) ownErrors.shift();
  if (away || gone || mute || full) { console.warn('[moopi]', line); return; }
  console.error('[moopi]', line);
  sendError(where, e);
}

/** Every error noted also goes to MOOPI by itself (POST /client/errors, backend app/client_errors.py): where,
 *  the message and a few stack lines, the platform and version — never what the person said or wrote. The
 *  same error once in ten minutes, at most 30 in a run; sending never throws. */
let errorApi = null, errorExt = '';
const errorsSent = new Map();
let errorsCount = 0;
function sendError(where, e) {
  try {
    if (!errorApi || errorsCount >= 30) return;
    const message = net.describe(e).slice(0, 500); // with fetch's real reason: "fetch failed (CERT_HAS_EXPIRED)"
    const key = where + '|' + message.slice(0, 120), now = Date.now();
    if (now - (errorsSent.get(key) || 0) < 10 * 60 * 1000) return;
    errorsSent.set(key, now); errorsCount += 1;
    const stack = String((e && e.stack) || '').split('\n').slice(1, 9).join('\n');
    const headers = { 'Content-Type': 'application/json' };
    if (errorApi.token) headers.Authorization = 'Bearer ' + errorApi.token;
    fetch(`${errorApi.base}/client/errors`, { method: 'POST', headers, body: JSON.stringify({ errors: [{
      source: 'desktop', kind: 'desktop', where: String(where).slice(0, 120), message, stack,
      platform: process.platform, version: errorExt,
    }] }) }).catch(() => {});
  } catch (err) { /* reporting must never break what it reports on */ }
}
function tailOf(file, max) {
  try { const st = fs.statSync(file); const fd = fs.openSync(file, 'r'); const len = Math.min(st.size, max);
    const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd); return buf.toString('utf8'); } catch (e) { return ''; }
}
function collectLogs(context, api, reason) {
  const parts = [];
  parts.push(`# MOOPI Desktop log report\nreason: ${reason}\ntime: ${new Date().toISOString()}\napp: ${vscode.env.appName} ${vscode.version} (${process.platform} ${process.arch})\nextension: ${context.extension.packageJSON.version}\nuser: ${api.me ? (api.me.id + ' ' + (api.me.name || '')) : 'not signed in'}\n`);
  parts.push('\n## own errors\n' + (ownErrors.join('\n') || '(none)') + '\n');
  // context.logUri = <user-data>/logs/<session>/window<N>/exthost/<publisher>.<name>
  const exthost = path.dirname(context.logUri.fsPath), windowDir = path.dirname(exthost), session = path.dirname(windowDir);
  const files = [];
  for (const f of ['main.log', 'sharedprocess.log', 'network.log']) files.push(path.join(session, f));
  for (const f of ['renderer.log']) files.push(path.join(windowDir, f));
  try { for (const f of fs.readdirSync(exthost)) { const full = path.join(exthost, f); if (fs.statSync(full).isFile()) files.push(full); else if (/claude|moopi|output_logging/i.test(f)) for (const g of fs.readdirSync(full)) files.push(path.join(full, g)); } } catch (e) {}
  for (const f of files) { const t = tailOf(f, 60 * 1024); if (t) parts.push(`\n## ${path.relative(session, f)}\n${t}\n`); }
  return parts.join('');
}
/** A report that could not go because the connection was away is kept — in memory and in a file beside the
 *  extension's own data, so closing the lid does not lose it — and goes when the connection is back: tried
 *  once a minute while one waits, and at the next start (22.11.2026: a report failed to send and was gone). */
let heldFile = null, heldTimer = null;
const logReports = net.holder(async (item) => {
  const token = errorApi && errorApi.token;
  if (!token) throw new Error('signed out');
  const r = await fetch(LOGS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8', Authorization: 'Bearer ' + token, 'X-MOOPI-Reason': item.reason }, body: item.text });
  if (!r.ok) throw new Error('HTTP ' + r.status);
}, (item) => {
  if (!heldFile) return;
  if (item) { fs.mkdirSync(path.dirname(heldFile), { recursive: true }); fs.writeFileSync(heldFile, JSON.stringify(item)); }
  else { try { fs.unlinkSync(heldFile); } catch (e) { /* none was saved */ } }
});
function retryHeldLogs() {
  if (heldTimer || !logReports.waiting) return;
  heldTimer = setInterval(async () => {
    let done = false;
    try { done = (await logReports.flush()) || !logReports.waiting; } catch (e) { done = true; noteError('sendLogs', e); }
    if (done) { clearInterval(heldTimer); heldTimer = null; }
  }, 60000);
  if (heldTimer.unref) heldTimer.unref();
}
/** At start: a report an earlier run could not send. */
function takeHeldLogs(context) {
  try {
    heldFile = path.join(context.globalStorageUri.fsPath, 'held-report.json');
    if (!fs.existsSync(heldFile)) return;
    const item = JSON.parse(fs.readFileSync(heldFile, 'utf8'));
    if (item && typeof item.text === 'string' && typeof item.reason === 'string') { logReports.take(item); retryHeldLogs(); }
    else fs.unlinkSync(heldFile);
  } catch (e) { try { fs.unlinkSync(heldFile); } catch (err) { /* nothing to remove */ } }
}
async function sendLogs(context, api, reason, quiet) {
  if (!api.token) { if (!quiet) vscode.window.showWarningMessage(t('signin')); return false; }
  try {
    const text = collectLogs(context, api, reason);
    const how = await logReports.send({ reason, text: text.slice(0, 1024 * 1024) });
    if (how === 'held') {
      ownErrors.push(`${new Date().toISOString()} sendLogs: offline: the report waits for the connection`);
      retryHeldLogs();
      if (!quiet) vscode.window.showInformationMessage(t('logs_later'));
      return false;
    }
    if (!quiet) vscode.window.showInformationMessage(t('logs_sent'));
    return true;
  } catch (e) {
    noteError('sendLogs', e);
    if (!quiet) vscode.window.showErrorMessage(t('logs_failed') + ': ' + (e.message || e));
    return false;
  }
}
/** The extension's own errors go to MOOPI by themselves, at most 3 reports an hour. */
let errorPingAt = 0;
function reportError(context, api, where, e) {
  noteError(where, e);
  if (net.offline(e) || net.closing(e) || quietVoice(where, e) || net.busy(e)) return; // nothing to report (and, offline, the report could not be sent anyway)
  const now = Date.now();
  if (now - errorPingAt > 60000) { errorPingAt = now; ping(context, api, `${where}: ${String((e && e.message) || e).slice(0, 300)}`).catch(() => {}); }
  if (now - logsSentAt > 3600 * 1000) { logsSentAt = now; logsSendCount = 0; }
  if (logsSendCount >= 3) return;
  logsSendCount += 1;
  setTimeout(() => sendLogs(context, api, 'auto:' + where, true), 3000);
}

/** Claude Code, from Open VSX, on the first start (the build ships MOOPI's extension; Claude's is theirs). */
let claudeState = 'missing';
function claudeInstalled() {
  return !!(vscode.extensions.getExtension('Anthropic.claude-code') || vscode.extensions.getExtension('anthropic.claude-code'));
}
/** Is Claude Code there? Looked at each time, not taken from the start-up chain: on 07.11.2026 a Windows
 *  window had Claude Code running while the flag still said "missing" (the chain that sets it never got
 *  that far), so the voice question stayed at "O'ylayapman…" for good and Limit typed nothing. */
function claudeIsReady() {
  if (claudeState !== 'ready' && claudeState !== 'installing' && claudeInstalled()) claudeState = 'ready';
  return claudeState === 'ready';
}
async function ensureClaude(context, api) {
  if (vscode.extensions.getExtension('Anthropic.claude-code') || vscode.extensions.getExtension('anthropic.claude-code')) { claudeState = 'ready'; if (api) sendState(context, api); return true; }
  claudeState = 'installing'; if (api) sendState(context, api);
  try {
    // VS Code's own "Installing…" notices would come up in English over the first start.
    let quiet = false;
    try { await vscode.commands.executeCommand('notifications.toggleDoNotDisturbMode'); quiet = true; } catch (e) {}
    try { await vscode.commands.executeCommand('workbench.extensions.installExtension', 'anthropic.claude-code'); }
    finally { if (quiet) await vscode.commands.executeCommand('notifications.toggleDoNotDisturbMode').then(undefined, () => {}); }
    // The panel opens after the reload (its place exists only then), and Claude's question comes with it: explained
    // here, before it. On 16.12.2026 the explanation came up in this window and went away with the reload.
    reloading = true;
    await context.globalState.update('moopi.claudePanel', true);
    for (let i = 0; i < 20 && !claudeInstalled(); i++) await new Promise((r) => setTimeout(r, 250));
    await explainTrust();
    claudeState = 'ready'; if (api) sendState(context, api);
    setTimeout(() => { reloading = false; vscode.commands.executeCommand('workbench.action.reloadWindow'); }, 500);
    return true;
  } catch (e) {
    claudeState = 'failed'; if (api) sendState(context, api);
    noteError('ensureClaude', e); vscode.window.showWarningMessage(t('claude_failed') + ' ' + ((e && e.message) || ''));
    return false;
  }
}

/** Claude Code's own panel, in the editor area: the chat in the middle of the MOOPI window. */
let reloading = false; // Claude Code has just been installed: the window reloads, and the panel opens then
let explaining = null; // what Claude is about to ask is being explained: whoever else opens the panel waits for that
const claudeExtension = () => vscode.extensions.getExtension('Anthropic.claude-code') || vscode.extensions.getExtension('anthropic.claude-code');
async function explainTrust() {
  if (!appCtx) return;
  explaining = explaining || trust.explain({ vscode, t, dir: WORKSPACE_DIR, ext: claudeExtension(), memory: appCtx.context.globalState })
    .catch((e) => noteError('trust', e)).finally(() => { explaining = null; });
  await explaining;
}
async function openClaude({ explained = false } = {}) {
  if (reloading) return;
  const ext = claudeExtension();
  if (!ext) { if (claudeState !== 'installing' && appCtx) await ensureClaude(appCtx.context, appCtx.api); return; }
  if (!explained) await explainTrust();
  if (!ext.isActive) { try { await ext.activate(); } catch (e) {} }
  const commands = await vscode.commands.getCommands(true);
  for (const c of ['claude-vscode.sidebar.open', 'claude-vscode.primaryEditor.open', 'claude-vscode.editor.open']) {
    if (commands.includes(c)) { try { await vscode.commands.executeCommand(c); return; } catch (e) {} }
  }
}

/** The work folder, ~/MOOPI: MOOPI's persona for Claude Code (CLAUDE.md, refreshed every start in the
 *  person's language), the MOOPI MCP server (.mcp.json) and Claude's settings (once; the person's own
 *  edits stay). A fresh installation has no folder open: MOOPI's is opened, and the window reloads with it. */
const WORKSPACE_DIR = path.join(require('os').homedir(), 'MOOPI');
function writeIfChanged(file, text) {
  let old = null; try { old = fs.readFileSync(file, 'utf8'); } catch (e) {}
  if (old !== text) fs.writeFileSync(file, text);
}
async function prepareWorkspace(context, api) {
  const bundled = (name) => fs.readFileSync(path.join(context.extensionUri.fsPath, 'workspace', name), 'utf8');
  try {
    fs.mkdirSync(path.join(WORKSPACE_DIR, '.claude'), { recursive: true });
    for (const sub of SYNC_FOLDERS) fs.mkdirSync(path.join(WORKSPACE_DIR, sub), { recursive: true });
    const code = (api.me && api.me.language) || lang();
    const tz = (api.me && api.me.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tashkent';
    await writeClaudeMd(context, api);
    fs.mkdirSync(path.join(WORKSPACE_DIR, memory.DIR_NAME), { recursive: true });
    writeLocalSettings(context);
    const time = (api.me && api.me.briefing_time) || '07:00';
    fs.mkdirSync(path.join(WORKSPACE_DIR, '.claude', 'commands'), { recursive: true });
    if (morning.ROUTINES_OPEN) { // the routine's set-up, once routines can reach MOOPI (morning.js)
      writeIfChanged(path.join(WORKSPACE_DIR, '.claude', 'commands', 'ertalabki-brifing.md'),
        bundled('ertalabki-brifing.md').replace(/\{time\}/g, time).replace(/\{timezone\}/g, tz).replace(/\{cron\}/g, memory.cronFor(time, tz)));
    }
    writeIfChanged(path.join(WORKSPACE_DIR, '.claude', 'commands', 'ertalabki-brifing-yoz.md'), bundled('ertalabki-brifing-yoz.md'));
    writeIfChanged(path.join(WORKSPACE_DIR, '.claude', 'commands', 'tanishuv.md'), bundled('tanishuv.md'));
    writeMcpConfig(context);
    const settingsPath = path.join(WORKSPACE_DIR, '.claude', 'settings.json');
    let own = {}; try { own = JSON.parse(fs.readFileSync(settingsPath, 'utf8')); } catch (e) {}
    const wanted = JSON.parse(bundled('settings.json'));
    const merged = { ...wanted, ...own, language: code === 'ru' ? 'russian' : 'uzbek', enableAllProjectMcpServers: true };
    writeIfChanged(settingsPath, JSON.stringify(merged, null, 2) + '\n');
  } catch (e) { noteError('prepareWorkspace', e); }
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (folder) return true;
  vscode.window.setStatusBarMessage(t('workspace_opening'), 5000);
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(WORKSPACE_DIR), { forceNewWindow: false });
  return false; // the window reloads with the folder; activate() runs again
}

/** ~/MOOPI/CLAUDE.md, MOOPI's page for Claude Code: the bundled rules in the person's language and, for the
 *  signed-in account, MOOPI's standing rules and the ready picture of the user (start.js) — what MOOPI last
 *  gave, kept in a file of the extension's own. Written again whenever any of it changes. */
function startFile(context) { return path.join(context.globalStorageUri.fsPath, 'start.json'); }
async function writeClaudeMd(context, api) {
  const code = (api.me && api.me.language) || lang();
  const tz = (api.me && api.me.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tashkent';
  const template = fs.readFileSync(path.join(context.extensionUri.fsPath, 'workspace', 'CLAUDE.md'), 'utf8');
  writeIfChanged(path.join(WORKSPACE_DIR, 'CLAUDE.md'), start.compose(template, {
    language: code === 'ru' ? 'rus tili' : "o'zbek tili (lotin)", timezone: tz, subscription: await subscriptionNote(api),
    start: api.token && api.me ? start.load(startFile(context), api.me.id) : null }));
}
/** MOOPI is asked for the rules and the picture: at start, every five minutes, when the window comes to the
 *  front, after a sign-in and a little after the memory folder changed. A failure leaves the last answer in
 *  place (the connection being away is not an error); a server that does not give it yet is not asked about. */
let startAskedAt = 0, startBusy = false, startFailedAt = 0, startReported = false;
const START_BACK_OFF_MS = 30 * 60000;
async function refreshStart(context, api, force) {
  if (!api.token || !api.me || startBusy) return;
  if (!force && Date.now() - startAskedAt < 60000) return;
  if (Date.now() - startFailedAt < START_BACK_OFF_MS) return; // a server fault: not asked again for half an hour
  startAskedAt = Date.now(); startBusy = true;
  // Whose answer this will be: the window may be another account's, or nobody's, by the time it comes.
  const who = api.me.id, token = api.token;
  try {
    const got = await start.ask(api);
    if (!api.me || api.me.id !== who || api.token !== token) return; // not this account's any more: dropped
    if (!got) return;
    start.save(startFile(context), who, got);
    await writeClaudeMd(context, api);
  } catch (e) {
    // The connection being away is nothing; a fault of the server is reported once in a run, not every five minutes.
    // The server's "a little later" (429) is neither: tried again at the next turn, as a lost connection is.
    const passing = net.offline(e) || net.busy(e);
    if (!passing) startFailedAt = Date.now();
    if (passing || !startReported) { startReported = startReported || !passing; noteError('start', e); }
    else console.warn('[moopi] start:', net.describe(e));
  } finally { startBusy = false; }
}
function startStart(context, api) {
  const every = setInterval(() => refreshStart(context, api, true), 5 * 60000);
  let after = null;
  const afterMemory = () => { clearTimeout(after); after = setTimeout(() => refreshStart(context, api, true), 10000); };
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (folder) {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, memory.DIR_NAME + '/**'));
    watcher.onDidCreate(afterMemory); watcher.onDidChange(afterMemory); watcher.onDidDelete(afterMemory);
    context.subscriptions.push(watcher);
  }
  context.subscriptions.push({ dispose: () => { clearInterval(every); clearTimeout(after); } },
    vscode.window.onDidChangeWindowState((st) => { if (st.focused) refreshStart(context, api, false); }),
    api.onChange(() => {
      // Signed out: the picture of that account leaves the computer. Either way the page is written anew at
      // once — it carries a picture only for the account that is signed in now — and MOOPI is asked again.
      if (!api.token) start.forget(startFile(context));
      writeClaudeMd(context, api).catch((e) => noteError('claudeMd', e));
      if (api.token) { startFailedAt = 0; setTimeout(() => refreshStart(context, api, true), 4000); }
    }));
  setTimeout(() => refreshStart(context, api, true), 5000);
}

/** A person on a Claude subscription (own billing, no key in MOOPI): MOOPI's server neither learns from their
 *  conversations nor writes their briefing, so Claude is told it keeps the memory itself (morning.js sees to the
 *  briefing). */
const onSubscription = morning.onSubscription;
async function subscriptionNote(api) {
  if (!onSubscription(api.me)) return '';
  return "\nFoydalanuvchi Claude obunasi bilan ishlaydi: MOOPI serveri uning suhbatlaridan o'zi o'rganmaydi — xotirani " +
    "faqat sen yuritasan, shuning uchun yozishni unutma. Ertalabki brifingni MOOPI Desktop o'zi tashkil qiladi.\n";
}

/** Claude Code's settings for ~/MOOPI that only this computer has (.claude/settings.local.json): the memory
 *  folder, auto-dream and the Stop hook (memory.js). The person's own entries there stay; a file that is not
 *  valid JSON is theirs and is left alone. */
function hookToken(context) {
  let token = context.globalState.get('moopi.hookToken');
  if (!token) { token = require('crypto').randomBytes(16).toString('hex'); context.globalState.update('moopi.hookToken', token); }
  return token;
}
function writeLocalSettings(context) {
  const file = path.join(WORKSPACE_DIR, '.claude', 'settings.local.json');
  let raw = null; try { raw = fs.readFileSync(file, 'utf8'); } catch (e) {}
  let current = {};
  if (raw !== null && raw.trim()) { try { current = JSON.parse(raw); } catch (e) { noteError('settings.local.json', e); return; } }
  const port = context.globalState.get('moopi.hookPort') || 47821;
  writeIfChanged(file, JSON.stringify(memory.localSettings(current, `http://127.0.0.1:${port}/stop`, hookToken(context)), null, 2) + '\n');
}

/** ~/MOOPI/.mcp.json: Claude Code's server "moopi" is the extension's bridge on 127.0.0.1 (bridge.js), so Claude
 *  reaches MOOPI's tools with Desktop's own sign-in; the person's other servers there stay. */
function writeMcpConfig(context) {
  const file = path.join(WORKSPACE_DIR, '.mcp.json');
  let raw = null; try { raw = fs.readFileSync(file, 'utf8'); } catch (e) {}
  let current = {};
  if (raw !== null && raw.trim()) { try { current = JSON.parse(raw); } catch (e) { noteError('.mcp.json', e); current = {}; } }
  const port = context.globalState.get('moopi.hookPort') || 47821;
  writeIfChanged(file, JSON.stringify(bridge.mcpConfig(current, `http://127.0.0.1:${port}/mcp`, hookToken(context)), null, 2) + '\n');
}
function connectorUrl() { return vscode.workspace.getConfiguration('moopi').get('connectorUrl', 'https://mcp.moopi.uz').replace(/\/$/, ''); }

/** MOOPI's memory as Claude's own (memory.js): the xotira/ folder kept the same as MOOPI's memory — on a change
 *  in the folder, every minute, when the window comes to the front, after a sign-in — and the Stop hook that
 *  asks Claude to save what matters. */
let memorySync = null;
async function startMemory(context, api) {
  const root = path.join(WORKSPACE_DIR, memory.DIR_NAME);
  memorySync = new memory.MemorySync({ root, api,
    store: { get: () => context.globalState.get('moopi.memsync'), set: (v) => context.globalState.update('moopi.memsync', v) },
    log: (where, e) => { if (e) reportError(context, api, where, e); else console.log('[moopi]', where); },
    onStuck: () => { vscode.window.showWarningMessage(t('memory_other_account')); } });
  const run = () => { if (api.token && api.me) memorySync.sync().catch((e) => reportError(context, api, 'memorySync', e)); };
  let timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(run, 2500); };
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (folder) {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, memory.DIR_NAME + '/**'));
    watcher.onDidCreate(soon); watcher.onDidChange(soon); watcher.onDidDelete(soon);
    context.subscriptions.push(watcher);
  }
  const every = setInterval(run, 60000);
  context.subscriptions.push({ dispose: () => { clearInterval(every); clearTimeout(timer); } },
    api.onChange(() => { if (api.token) { setTimeout(run, 3000); prepareWorkspace(context, api).catch(() => {}); } }),
    vscode.window.onDidChangeWindowState((st) => { if (st.focused) soon(); }));
  setTimeout(run, 4000);
  const tokens = new bridge.Tokens({ connectorUrl: connectorUrl(), appToken: () => api.token, userId: () => api.me && api.me.id,
    store: { get: async () => { try { return JSON.parse((await context.secrets.get('moopi.mcpTokens')) || 'null'); } catch (e) { return null; } },
             set: async (v) => { if (v) await context.secrets.store('moopi.mcpTokens', JSON.stringify(v)); else await context.secrets.delete('moopi.mcpTokens'); } } });
  context.subscriptions.push(api.onChange(() => { if (!api.token) context.secrets.delete('moopi.mcpTokens').then(() => {}, () => {}); }));
  const started = await memory.startHookServer({ token: hookToken(context), memoryDir: root,
    port: context.globalState.get('moopi.hookPort') || 47821, isOn: () => !!api.token, log: (where, e) => noteError(where, e),
    mcp: (req, res) => bridge.forward(req, res, { mcpUrl: connectorUrl() + '/mcp', tokens, log: (where, e) => noteError(where, e) }) });
  if (!started) { noteError('memoryHook', new Error('no free port on 127.0.0.1')); return; }
  context.subscriptions.push({ dispose: () => started.server.close() });
  if (started.port !== context.globalState.get('moopi.hookPort')) {
    await context.globalState.update('moopi.hookPort', started.port);
    writeLocalSettings(context);
    writeMcpConfig(context);
  }
}

/** The morning briefing inside the subscription (morning.js): every five minutes and when the window comes to the
 *  front. What types into Claude's panel waits until MOOPI Desktop is in front and Claude is not answering. */
function claudeBusy() {
  const dir = transcriptDir(); if (!dir) return false;
  try { return fs.readdirSync(dir).some((n) => n.endsWith('.jsonl') && Date.now() - fs.statSync(path.join(dir, n)).mtimeMs < 60000); } catch (e) { return false; }
}
/** Did a conversation of Claude's in ~/MOOPI get a new line after [since] (it took the command)? Waits up to [ms]. */
async function claudeStartedSince(since, ms) {
  const dir = transcriptDir(); if (!dir) return true; // nothing to look at: trust the keys
  for (let waited = 0; waited <= ms; waited += 2000) {
    try { if (fs.readdirSync(dir).some((n) => n.endsWith('.jsonl') && fs.statSync(path.join(dir, n)).mtimeMs > since)) return true; } catch (e) {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}
async function connectClaudeAi(context, api) {
  try {
    const r = await fetch(connectorUrl() + '/connector/desktop-link', { method: 'POST', headers: { Authorization: 'Bearer ' + api.token } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const { url } = await r.json();
    await openOutside(url);
  } catch (e) {
    reportError(context, api, 'connectClaudeAi', e);
    vscode.window.showWarningMessage(t('connect_failed').replace('{e}', String(e.message || e)));
  }
}
let morningBusy = false, morningCheckedAt = 0;
let morningPending = null, morningTimer = null, morningTyping = false;
let morningTried = { key: '', tries: 0 }; // tries of today's command: 3 at most a day
async function morningCheck(context, api) {
  if (morningBusy || !api.token) return;
  morningBusy = true; morningCheckedAt = Date.now();
  try {
    const me = await api.get('/auth/me');
    if (!me) return;
    api.me = me;
    if (!morning.onSubscription(me)) return;
    const state = context.globalState.get('moopi.morning') || {};
    const today = await api.get('/today').catch(() => null);
    const action = morning.decide({ me, today, state });
    if (!action) { morningPending = null; return; }
    if (action === 'offerConnect') {
      const first = context.globalState.get('moopi.firstSeenAt');
      if (first && Date.now() - first < 24 * 3600 * 1000) return; // not on the first day
      await context.globalState.update('moopi.morning', { ...state, offeredAt: Date.now() });
      const pick = await vscode.window.showInformationMessage(t('connect_offer'), t('connect_yes'), t('later'));
      if (pick === t('connect_yes')) await connectClaudeAi(context, api);
      return;
    }
    const command = action === 'setupRoutine' ? '/ertalabki-brifing' : '/ertalabki-brifing-yoz';
    const date = morning.localNow(me.timezone || 'Asia/Tashkent').date;
    if (morningTried.key !== command + ' ' + date) morningTried = { key: command + ' ' + date, tries: 0 };
    if (morningTried.tries >= 3) { morningPending = null; return; }
    morningPending = { command, done: action === 'setupRoutine' ? { routineSetupFor: me.id } : { wroteOn: date }, until: Date.now() + 10 * 60000 };
  } catch (e) { noteError('morning', e); } finally { morningBusy = false; }
  if (morningPending) await morningType(context, api);
}
/** The morning command goes into Claude only when nothing of the person's can be hit (owner, 08.11.2026:
 *  "boshqa dasturga tushib qolishi mumkin — yechim topish kerak"): MOOPI Desktop's window is the one in front
 *  (MOOPI never brings it forward for this) and the person has not touched the keyboard or mouse for a few
 *  seconds; the command is put into the input box of a new conversation by Claude Code itself (no clipboard,
 *  no keys), and the one key left, Enter, is sent only while the window is still in front. Otherwise it waits:
 *  for the window to come forward, or a little while when the person is busy in it. */
async function morningType(context, api) {
  clearTimeout(morningTimer); morningTimer = null;
  const p = morningPending;
  if (!p || morningTyping) return;
  if (Date.now() > p.until) { morningPending = null; return; }
  const later = (ms) => { morningTimer = setTimeout(() => morningType(context, api), ms); };
  if (!claudeIsReady() || claudeBusy()) return later(60000);
  let st = null, plain = false;
  try { st = await platform.frontState(); } catch (e) {
    if (!e || e.code !== 'guard') { morningNoAccess(context, e); return; }
    // the system could not be asked (reported): the editor's own word on its focus, as before 0.9.6
    noteError('morning: front', e); plain = true; st = { front: vscode.window.state.focused, idle: null };
  }
  if (!st.front) return; // the window coming forward (onDidChangeWindowState) or the next round tries again
  if (st.idle !== null && st.idle < morning.IDLE_BEFORE) return later(20000);
  morningTyping = true;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // The first try: Claude Code puts the command into a new conversation's input box itself. When that did
    // not start anything, the next try pastes it there (the paste, too, only into this window).
    const prefill = !morningTried.tries;
    morningTried.tries += 1;
    try {
      if (prefill) await vscode.commands.executeCommand('claude-vscode.editor.open', undefined, p.command, undefined, undefined, undefined, { programmatic: 'honor-preferred-location' });
      else { await openClaude(); await vscode.commands.executeCommand('claude-vscode.newConversation'); }
    } catch (e) { noteError('morning: open', e); return later(10 * 60000); }
    await wait(1500);
    try { await vscode.commands.executeCommand('claude-vscode.focus'); } catch (e) {}
    await wait(400);
    const since = Date.now();
    try {
      if (plain && !vscode.window.state.focused) { morningTried.tries -= 1; return later(60000); }
      if (!prefill) await vscode.env.clipboard.writeText(p.command);
      if (prefill) await (plain ? platform.pressEnterPlain() : platform.pressEnter());
      else await (plain ? platform.pasteAndEnterPlain(true) : platform.pasteAndEnter(true));
    } catch (e) {
      if (e && e.code === 'front') { morningTried.tries -= 1; return later(60000); } // another window came forward; nothing was sent
      morningNoAccess(context, e); return;
    }
    if (!(await claudeStartedSince(since, 20000))) {
      noteError('morning: Claude did not take the command', new Error(`${p.command}, try ${morningTried.tries}${prefill ? ' (prefill)' : ' (paste)'}`));
      morningPending = null; // the next round (5 minutes) tries again, the paste way
      return;
    }
    morningPending = null;
    await context.globalState.update('moopi.morning', { ...(context.globalState.get('moopi.morning') || {}), ...p.done });
  } finally { morningTyping = false; }
}
/** macOS without the keyboard permission: said once a day, with the button to the system's pane. */
async function morningNoAccess(context, e) {
  if (!e || e.code !== 'ax') { noteError('morning: keys', e); return; }
  const today = new Date().toISOString().slice(0, 10);
  if (context.globalState.get('moopi.morningAxOn') === today) return;
  await context.globalState.update('moopi.morningAxOn', today);
  const pick = await vscode.window.showInformationMessage(t('morning_need_ax'), t('open_settings'));
  if (pick) platform.openAccessibility();
}
function startMorning(context, api) {
  const every = setInterval(() => morningCheck(context, api), 5 * 60000);
  context.subscriptions.push({ dispose: () => { clearInterval(every); clearTimeout(morningTimer); } },
    vscode.window.onDidChangeWindowState((st) => {
      if (!st.focused) return;
      setTimeout(() => { if (morningPending) morningType(context, api); else if (Date.now() - morningCheckedAt > 2 * 60000) morningCheck(context, api); }, 3000);
    }),
    vscode.commands.registerCommand('moopi.connectClaudeAi', () => connectClaudeAi(context, api)));
  setTimeout(() => morningCheck(context, api), 90000);
}

/** What the app's Desktop section shows, sent after every change. */
let updating = '', installedTag = '';
function claudeVersion() {
  const ext = vscode.extensions.getExtension('Anthropic.claude-code') || vscode.extensions.getExtension('anthropic.claude-code');
  return ext ? String((ext.packageJSON && ext.packageJSON.version) || '') : '';
}
function pushToApp(msg) { if (appPanel) appPanel.webview.postMessage({ fromMoopiDesktop: true, ...msg }); }
/** Claude Code's real sign-in on this computer ('active' | 'none' | 'unknown'): the app shows one chat by it. */
let claudeAccount = 'unknown', claudeAccountAt = 0, claudeAccountSaid = false, claudeAccountMissed = 0;
async function refreshClaudeAccount(context, api, force) {
  if (!force && Date.now() - claudeAccountAt < 60000) return;
  claudeAccountAt = Date.now();
  const ext = vscode.extensions.getExtension('Anthropic.claude-code') || vscode.extensions.getExtension('anthropic.claude-code');
  const next = ext ? await claudeAccountCheck.check(ext.extensionPath) : 'none';
  // One question without an answer (the computer has just woken, Claude Code is being updated — 16.12.2026) changes
  // nothing and is no error: what was known stays, and it is asked again in a minute. Three in a row are.
  claudeAccountMissed = next === 'unknown' ? claudeAccountMissed + 1 : 0;
  if (claudeAccountMissed && claudeAccountMissed < 3) return;
  if (next === 'unknown' && !claudeAccountSaid) { claudeAccountSaid = true; noteError('claudeAccount', new Error('auth status gave no answer')); }
  if (next !== claudeAccount) { claudeAccount = next; sendState(context, api); }
}
function startClaudeAccount(context, api) {
  const ask = (force) => refreshClaudeAccount(context, api, force).catch((e) => noteError('claudeAccount', e));
  ask(true);
  context.subscriptions.push(vscode.window.onDidChangeWindowState((st) => { if (st.focused) ask(false); }));
  let tick = 0; // while signed out, soon after the person signs in; while signed in, now and then
  const timer = setInterval(() => { tick += 1; if (claudeAccount === 'active' && !claudeAccountMissed ? tick % 5 === 0 : vscode.window.state.focused) ask(true); }, 60000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}
/** A person on a subscription whose business passport is still the template: the app offers the introduction. */
function introNeeded(api) {
  if (claudeAccount !== 'active' || !onSubscription(api.me)) return false;
  try { return claudeAccountCheck.passportEmpty(fs.readFileSync(path.join(WORKSPACE_DIR, 'xotira', 'biznes-pasporti.md'), 'utf8')); }
  catch (e) { return true; }
}
function sendState(context, api) {
  pushToApp({ moopi: 'state', platform: process.platform, arch: process.arch, appVersion: vscode.version,
    extVersion: context.extension.packageJSON.version, claudeVersion: claudeVersion(), claudeState: (claudeIsReady(), claudeState), claudeAccount,
    claudeModel: modelNow().model, claudeModelName: modelNow().name, claudeModelLight: modelNow().light, introNeeded: introNeeded(api), voice: !!voice.on,
    voiceAway: context.globalState.get('moopi.voiceAway') !== false, voiceShort: context.globalState.get('moopi.voiceShort') !== false,
    assistantVoice: context.globalState.get('moopi.assistantVoice') !== false, brain: claudeIsReady(),
    launchAtLogin: !!context.globalState.get('moopi.launchAtLogin'), hotkey: String(context.globalState.get('moopi.hotkey') || ''),
    dictation: (platform.MAC || platform.WIN) ? dictation.state : 'unsupported', lastDictation: dictation.last,
    assistant: assistant.current(), updating, usageShare: usageShare.data,
    watchFolders: watch.folders(context), quickActions: quick.list(context, (api.me && api.me.language) || lang()),
    briefingAloud: context.globalState.get('moopi.briefingAloud') !== false, explorerMenu: !!context.globalState.get('moopi.explorerMenu') });
}
async function desktopAction(context, api, action, value) {
  const ctx = assistantContext(context, api);
  if (action === 'voice') setVoice(context, !!value);
  else if (action === 'voiceAway') await context.globalState.update('moopi.voiceAway', !!value);
  else if (action === 'voiceShort') await context.globalState.update('moopi.voiceShort', !!value);
  else if (action === 'assistantVoice') await context.globalState.update('moopi.assistantVoice', !!value);
  else if (action === 'dictate') await toggleDictation(context, api);
  else if (action === 'talk') await assistant.talk(ctx);
  else if (action === 'assistant') assistant.open(ctx, true);
  else if (action === 'voiceChat') assistant.openBig(ctx);
  else if (action === 'askScreen') await assistant.askScreen(ctx);
  else if (action === 'askClipboard') await assistant.askClipboard(ctx);
  else if (action === 'usage') await assistant.usage(ctx);
  else if (action === 'startIntro') await assistant.typeToPanel(ctx, '/tanishuv');
  else if (action === 'installClaude') { if (await ensureClaude(context, api)) await openClaude(); }
  else if (action === 'launchAtLogin') {
    await context.globalState.update('moopi.launchAtLogin', !!value);
    await applyStartup(context, api);
    vscode.window.showInformationMessage(t(value ? 'launch_on' : 'launch_off'));
  } else if (action === 'hotkey') {
    const k = String(value || '').trim();
    if (k && !/^((ctrl|alt|shift)\+){1,3}[a-z0-9]$/i.test(k)) vscode.window.showWarningMessage(t('hotkey_bad'));
    else {
      await context.globalState.update('moopi.hotkey', k);
      armHotkey(context, api);
      vscode.window.showInformationMessage(k ? t('hotkey_set').replace('{k}', k) : t('hotkey_cleared'));
    }
  } else if (action === 'sendLogs') await sendLogs(context, api, 'user', false);
  else if (action === 'checkUpdate') await checkUpdate(context, api, true);
  else if (action === 'watchAdd') await watch.add(context, ctx);
  else if (action === 'watchRemove') await watch.remove(context, ctx, String(value || ''));
  else if (action === 'quickRun') quick.run(context, ctx, String(value || '')).catch((e) => reportError(context, api, 'quick', e));
  else if (action === 'quickAdd' && value && typeof value === 'object') await quick.addAction(context, (api.me && api.me.language) || lang(), value.title, value.prompt);
  else if (action === 'quickRemove') await quick.removeAction(context, (api.me && api.me.language) || lang(), String(value || ''));
  else if (action === 'briefingAloud') await context.globalState.update('moopi.briefingAloud', !!value);
  else if (action === 'explorerMenu') {
    await context.globalState.update('moopi.explorerMenu', !!value);
    try { await platform.explorerMenu(!!value, lang() === 'ru' ? 'Отправить в MOOPI' : "MOOPI'ga yuborish", path.join(WORKSPACE_DIR, 'fayllar')); vscode.window.showInformationMessage(t(value ? 'explorer_on' : 'explorer_off')); }
    catch (e) { reportError(context, api, 'explorerMenu', e); }
  }
  sendState(context, api);
}

/** What the assistant and the brain need from the window: strings, the API, the log, Claude's panel. */
function assistantContext(context, api) {
  const ctx = {
    context, api, t, lang, noteError, openClaude, claudeStartedSince,
    reportError: (where, e) => reportError(context, api, where, e),
    sendState: () => sendState(context, api),
    assistantVoice: () => context.globalState.get('moopi.assistantVoice') !== false,
    claudeReady: () => claudeIsReady(),
    claudeState: () => claudeState,
    osNotify,
  };
  ctx.onReport = (kind, text, tool, final, asUser) => assistant.report(ctx, kind, text, tool, final, asUser);
  ctx.typeToPanel = (text, image) => assistant.typeToPanel(ctx, text, image);
  return ctx;
}

/** moopi://moopi.moopi-desktop/signin?code=… — the system browser hands the session over after Google
 *  (the server's one-time code, traded for a token here); ?error=… says why it did not. */
function registerUri(context, api) {
  context.subscriptions.push(vscode.window.registerUriHandler({
    handleUri: async (uri) => {
      try {
        const params = new URLSearchParams(uri.query);
        if (uri.path !== '/signin') return;
        if (params.get('error')) { vscode.window.showWarningMessage(t('signin_failed').replace('{e}', params.get('error'))); return; }
        const code = params.get('code'); if (!code) return;
        const r = await api.post('/auth/desktop/exchange', { code });
        const token = r && r.token; if (!token) throw new Error('no token');
        api.token = token; await context.secrets.store('moopi.token', token);
        try { api.me = await api.get('/auth/me'); } catch (e) {}
        api.emit();
        pushToApp({ moopi: 'token', token });
        if (appPanel) appPanel.reveal(vscode.ViewColumn.One, false);
        vscode.window.showInformationMessage(t('signed_in_google'));
      } catch (e) {
        reportError(context, api, 'uri', e);
        vscode.window.showWarningMessage(t('signin_failed').replace('{e}', String((e && e.message) || e)));
      }
    },
  }));
}

/** The extension updates itself from GitHub releases (moopi.moopi-desktop-<version>.vsix): a newer release
 *  is installed over the built-in copy by itself and runs from the next start — fixes reach people within a
 *  day, no new Desktop build. Checked 20 s after start and every 6 hours; "MOOPI: Yangilanishni tekshirish"
 *  at will, which loads the new version at once. */
function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
/** [atStart]: the check made as the window comes up — the new version is loaded at once, nothing is being done yet. */
async function checkUpdate(context, api, manual, atStart) {
  const conf = vscode.workspace.getConfiguration('moopi');
  if (!manual && !conf.get('autoUpdate', true)) return;
  const current = context.extension.packageJSON.version;
  const repo = conf.get('updateRepo', 'mnekboyev99-1/moopi-desktop');
  try {
    const { tag, url } = await update.latestRelease(repo);
    if (compareVersions(tag, current) <= 0) { if (manual) vscode.window.showInformationMessage(t('up_to_date').replace('{v}', current)); return; }
    // By itself (owner, 27.11.2026). From 08.11 a notice with "Yangilash" waited for a press — and one person
    // stayed on 0.9.9 for four days, closing the window with the notice still open. Now the new version is
    // installed quietly, with no notice and no reload under the person's hands: it is the one that runs from
    // the next start. The menu's own "check" still loads it at once, since the person asked.
    if (!manual && installedTag === tag) return; // already in place, waiting for the next start
    updating = t('updating').replace('{v}', tag); sendState(context, api);
    const file = path.join(require('os').tmpdir(), `moopi.moopi-desktop-${tag}.vsix`);
    const dl = await fetch(url, { headers: { 'User-Agent': 'moopi-desktop' } });
    if (!dl.ok) throw new Error('HTTP ' + dl.status);
    fs.writeFileSync(file, Buffer.from(await dl.arrayBuffer()));
    await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(file));
    try { fs.unlinkSync(file); } catch (e) {}
    installedTag = tag;
    updating = t('updated').replace('{v}', tag); sendState(context, api);
    if (!manual) return;
    // The person asked from the menu: the new version comes up right away.
    vscode.window.showInformationMessage(t('update_reloading').replace('{v}', tag));
    setTimeout(() => vscode.commands.executeCommand('workbench.action.reloadWindow'), 2000);
  } catch (e) {
    updating = ''; sendState(context, api); noteError('checkUpdate', e);
    if (manual) vscode.window.showWarningMessage(t('update_failed') + ': ' + ((e && e.message) || e));
  }
}

/** "Gapirib yozish": the microphone (macOS: MOOPI's own recorder; Windows: the system's MCI through PowerShell —
 *  nothing to install), MOOPI's speech-to-text (ElevenLabs, Uzbek and Russian), the text onto the clipboard and
 *  Claude's input focused — one Ctrl+V. Tap to start, tap again to stop; nothing else ends it, as the bar. */
const dictation = { state: 'idle', rec: null, last: '', timer: null };
async function toggleDictation(context, api) {
  if (!platform.MAC && !platform.WIN) { vscode.window.showInformationMessage(t('dictate_unsupported')); return; }
  if (!api.token) { vscode.window.showWarningMessage(t('signin')); return; }
  if (dictation.state === 'recording') return finishDictation(context, api);
  if (dictation.state !== 'idle') return;
  try {
    dictation.rec = platform.startRecording(context.extensionPath, platform.MAX_RECORD_SECONDS);
    dictation.state = 'recording'; sendState(context, api);
    vscode.window.setStatusBarMessage(t('dictate_recording'), 8000);
    // The limit is counted from the moment the recorder records (or, should it never say so, ten seconds on).
    const rec = dictation.rec;
    const arm = () => {
      if (dictation.rec !== rec || dictation.timer) return;
      dictation.timer = setTimeout(() => {
        vscode.window.showInformationMessage(t('dictate_limit').replace('{n}', String(Math.round(platform.MAX_RECORD_SECONDS / 60))));
        finishDictation(context, api).catch(() => {});
      }, platform.MAX_RECORD_SECONDS * 1000);
    };
    rec.ready.then(arm); setTimeout(arm, 10000);
  } catch (e) { dictation.state = 'idle'; reportError(context, api, 'dictate', e); vscode.window.showWarningMessage(t('dictate_failed') + ': ' + ((e && e.message) || e)); }
}
async function finishDictation(context, api) {
  const rec = dictation.rec; if (!rec) return;
  clearTimeout(dictation.timer); dictation.timer = null; dictation.rec = null;
  dictation.state = 'working'; sendState(context, api);
  try {
    const { file } = await rec.stop();
    platform.warmRecorder(); // Windows: the helper for the next recording, if this run has none
    const { text, lost } = await assistant.hear(api, file); // a long one goes up in pieces, as the bar's
    try { fs.unlinkSync(file); } catch (e) {}
    if (!text) throw new Error('empty transcript');
    if (lost) vscode.window.showWarningMessage(t('as_piece_lost'));
    dictation.last = text.slice(0, 300);
    await vscode.env.clipboard.writeText(text);
    await openClaude();
    try { await vscode.commands.executeCommand('claude-vscode.focus'); } catch (e) {}
    vscode.window.showInformationMessage(t('dictate_copied'));
  } catch (e) {
    // Let go before anything was recorded: the person's tap, nothing to report (platform.recordingVerdict).
    if (e && e.code === 'short') { console.warn('[moopi] dictate:', e.message); vscode.window.showInformationMessage(t('as_too_short')); }
    else { reportError(context, api, 'dictate', e); vscode.window.showWarningMessage(t('dictate_failed') + ': ' + ((e && e.message) || e)); }
  } finally { dictation.state = 'idle'; sendState(context, api); }
}

/** Start with the computer: a shortcut in Windows' Startup folder (its hotkey opens MOOPI Desktop from
 *  anywhere — a Windows shortcut feature; without start-up the shortcut sits in the Start menu instead), a
 *  LaunchAgent on the Mac. */
function psQuote(v) { return "'" + String(v).replace(/'/g, "''") + "'"; }
function execPowershell(script) {
  return new Promise((resolve, reject) => {
    require('child_process').execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true }, (e, out, errText) => e ? reject(new Error(String(errText || e.message).slice(0, 300))) : resolve(out));
  });
}
async function applyStartup(context, api) {
  const on = !!context.globalState.get('moopi.launchAtLogin');
  try {
    if (process.platform === 'win32') {
      const menu = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
      const startup = path.join(menu, 'Startup', 'MOOPI Desktop.lnk'), programs = path.join(menu, 'MOOPI Desktop (tezkor).lnk');
      const target = on ? startup : '';
      await execPowershell(`$w = New-Object -ComObject WScript.Shell
foreach ($p in @(${psQuote(startup)}, ${psQuote(programs)})) { if (Test-Path $p) { Remove-Item $p -Force } }
if (${psQuote(target)} -ne '') { $s = $w.CreateShortcut(${psQuote(target)}); $s.TargetPath = ${psQuote(process.execPath)}; $s.WorkingDirectory = ${psQuote(path.dirname(process.execPath))}; $s.Save() }`);
    } else if (process.platform === 'darwin') {
      const plist = path.join(require('os').homedir(), 'Library', 'LaunchAgents', 'uz.moopi.desktop.plist');
      const cp = require('child_process');
      if (!on) { try { cp.execFileSync('launchctl', ['unload', plist]); } catch (e) {} try { fs.unlinkSync(plist); } catch (e) {} return; }
      const i = process.execPath.indexOf('.app/'); if (i < 0) return;
      const app = process.execPath.slice(0, i + 4);
      fs.mkdirSync(path.dirname(plist), { recursive: true });
      fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>uz.moopi.desktop</string>
<key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-a</string><string>${app}</string></array>
<key>RunAtLoad</key><true/></dict></plist>
`);
      try { cp.execFileSync('launchctl', ['load', plist]); } catch (e) {}
    }
  } catch (e) { reportError(context, api, 'startup', e); }
}

/** This installation reports itself to MOOPI (which versions, where; an error when one happens): the owner's
 *  Platforma page. At most once in 10 minutes without an error. */
let pingedAt = 0;
function clientId(context) {
  let id = context.globalState.get('moopi.clientId');
  if (!id) { id = require('crypto').randomBytes(12).toString('hex'); context.globalState.update('moopi.clientId', id); }
  return id;
}
async function ping(context, api, error) {
  if (!api.token) return;
  if (!error && Date.now() - pingedAt < 600000) return;
  pingedAt = Date.now();
  try {
    await api.post('/desktop/ping', { client_id: clientId(context), platform: process.platform, arch: process.arch, app_version: vscode.version,
      extension_version: context.extension.packageJSON.version, claude_version: claudeVersion(), claude_model: modelNow().model.slice(0, 64),
      error: error ? String(error).slice(0, 2000) : null });
  } catch (e) { noteError('ping', e); }
}

/** Every conversation in Claude's panel is MOOPI's too (owner's rule, 05.11.2026: nothing said in the
 *  app is lost, yesterday's work is known tomorrow). The extension follows Claude Code's transcript files
 *  (the unmodified binary writes them) and sends each new turn — the person's words and Claude's answers,
 *  never tool traffic — to MOOPI, where it is a conversation like the app's own: on the phone, summed up
 *  and learned from by the background passes. A file's offset is kept and moved only after MOOPI took the
 *  batch (a batch sent twice is recognised there by the turns' ids), so a failed send is simply sent again. */
const transcripts = { pending: new Set(), timer: null, busy: false };
function parseTurn(line) {
  let d; try { d = JSON.parse(line); } catch (e) { return null; }
  if ((d.type !== 'user' && d.type !== 'assistant') || d.isSidechain || d.isMeta || d.isCompactSummary || !d.uuid) return null;
  const c = d.message && d.message.content;
  let text = '';
  if (typeof c === 'string') text = c;
  else if (Array.isArray(c)) text = c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
  text = text.trim();
  if (!text || /^<(command-name|command-message|local-command|system-reminder|bash-input|bash-stdout|bash-stderr)/.test(text)) return null;
  return { id: String(d.uuid).slice(0, 64), role: d.type, text: text.slice(0, 40000), at: d.timestamp || null };
}
function syncTranscript(context, api, file) {
  transcripts.pending.add(file);
  clearTimeout(transcripts.timer);
  transcripts.timer = setTimeout(() => flushTranscripts(context, api).catch((e) => noteError('transcripts', e)), 3000);
}
async function flushTranscripts(context, api) {
  if (transcripts.busy || !api.token) return;
  transcripts.busy = true;
  try {
    const offsets = { ...(context.globalState.get('moopi.transcriptOffsets') || {}) };
    for (const file of [...transcripts.pending]) {
      transcripts.pending.delete(file);
      let st; try { st = fs.statSync(file); } catch (e) { continue; }
      let from = offsets[file] || 0; if (from > st.size) from = 0; // the file was replaced: from the start
      if (st.size <= from) continue;
      const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(st.size - from);
      fs.readSync(fd, buf, 0, buf.length, from); fs.closeSync(fd);
      const text = buf.toString('utf8'); const cut = text.lastIndexOf('\n');
      if (cut < 0) continue; // an unfinished line: next time
      const turns = text.slice(0, cut).split('\n').map(parseTurn).filter(Boolean);
      const session = path.basename(file, '.jsonl');
      let ok = true;
      for (let i = 0; i < turns.length && ok; i += 200) {
        try { await api.post('/desktop/transcript', { session, messages: turns.slice(i, i + 200) }); }
        catch (e) { ok = false; noteError('transcript', e); }
      }
      if (ok) offsets[file] = from + Buffer.byteLength(text.slice(0, cut + 1));
    }
    const keys = Object.keys(offsets); if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete offsets[k];
    await context.globalState.update('moopi.transcriptOffsets', offsets);
  } finally { transcripts.busy = false; }
}
/** Everything in the transcript folder, now and every 10 minutes: what the watcher missed, what was said
 *  while MOOPI was unreachable, and a fresh installation's history. */
function sweepTranscripts(context, api) {
  const dir = transcriptDir(); if (!dir || !api.token) return;
  let names = []; try { names = fs.readdirSync(dir); } catch (e) { return; }
  for (const name of names) if (name.endsWith('.jsonl')) transcripts.pending.add(path.join(dir, name));
  if (transcripts.pending.size) syncTranscript(context, api, [...transcripts.pending][0]);
}

/** What MOOPI takes of the person's Claude limits, read from Claude Code's own transcript files on this
 *  computer (no request to Anthropic, no credentials): every answer's tokens in ~/MOOPI's sessions against
 *  every other project's, weighted by the model's price, over the last 7 days and the last 5 hours. Files are
 *  read from where the last scan stopped (offsets in globalState); the sums live in hour buckets. Approximate:
 *  Anthropic's own limit units are not published and other devices are not seen. */
const usageShare = { data: null, busy: false };
const USAGE_PRICE = { // USD per million tokens: input, output — the weight of a model against the limits
  'claude-fable-5-1': [10, 50], 'claude-opus-5-5': [4, 20], 'claude-opus-5': [5, 25], 'claude-opus-4-8': [5, 25],
  'claude-sonnet-5-5': [2, 10], 'claude-sonnet-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
function usagePrice(model) {
  const m = String(model || '');
  for (const k of Object.keys(USAGE_PRICE)) if (m.startsWith(k)) return USAGE_PRICE[k];
  return m.includes('haiku') ? [0.1, 0.5] : m.includes('sonnet') ? [2, 10] : m.includes('opus') ? [5, 25] : [10, 50];
}
async function scanUsage(context) {
  if (usageShare.busy) return;
  usageShare.busy = true;
  try {
    const root = path.join(require('os').homedir(), '.claude', 'projects');
    const mine = transcriptDir();
    const now = Date.now(), week = now - 7 * 864e5;
    const offsets = Object.assign({}, context.globalState.get('moopi.usageOffsets') || {});
    const buckets = Object.assign({}, context.globalState.get('moopi.usageBuckets') || {}); // hour → {m, o, mr, or}
    for (const key of Object.keys(buckets)) if (Number(key) * 36e5 < week) delete buckets[key];
    let dirs = []; try { dirs = fs.readdirSync(root); } catch (e) { return; }
    for (const d of dirs) {
      const dir = path.join(root, d);
      const isMoopi = !!mine && path.resolve(dir) === path.resolve(mine);
      let files = []; try { files = fs.readdirSync(dir); } catch (e) { continue; }
      for (const f of files) {
        if (!f.endsWith('.jsonl')) continue;
        const file = path.join(dir, f);
        let st; try { st = fs.statSync(file); } catch (e) { continue; }
        if (st.mtimeMs < week) { delete offsets[file]; continue; }
        const from = Math.min(offsets[file] === undefined ? Math.max(0, st.size - 16 * 1024 * 1024) : offsets[file], st.size);
        if (st.size <= from) { offsets[file] = st.size; continue; }
        const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(st.size - from);
        try { fs.readSync(fd, buf, 0, buf.length, from); } finally { fs.closeSync(fd); }
        const text = buf.toString('utf8'); const cut = text.lastIndexOf('\n');
        offsets[file] = from + Buffer.byteLength(text.slice(0, cut + 1));
        const seen = new Set();
        for (const line of text.slice(0, cut).split('\n')) {
          if (!line.includes('"usage"')) continue;
          let e; try { e = JSON.parse(line); } catch (err) { continue; }
          if (e.type !== 'assistant' || !e.message || !e.message.usage) continue;
          const t = Date.parse(e.timestamp || ''); if (!(t >= week)) continue;
          if (e.requestId) { if (seen.has(e.requestId)) continue; seen.add(e.requestId); } // one request, several blocks
          const u = e.message.usage, [pi, po] = usagePrice(e.message.model);
          const units = ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1) * pi + (u.output_tokens || 0) * po;
          const b = buckets[Math.floor(t / 36e5)] || (buckets[Math.floor(t / 36e5)] = { m: 0, o: 0, mr: 0, or: 0 });
          if (isMoopi) { b.m += units; b.mr += 1; } else { b.o += units; b.or += 1; }
        }
        await new Promise((r) => setImmediate(r)); // the host breathes between files
      }
    }
    await context.globalState.update('moopi.usageOffsets', offsets);
    await context.globalState.update('moopi.usageBuckets', buckets);
    const sum = (since) => {
      const out = { moopi: 0, other: 0, moopiRequests: 0, otherRequests: 0 };
      for (const [k, b] of Object.entries(buckets)) if (Number(k) * 36e5 >= since) { out.moopi += b.m; out.other += b.o; out.moopiRequests += b.mr; out.otherRequests += b.or; }
      out.share = out.moopi + out.other > 0 ? Math.round(100 * out.moopi / (out.moopi + out.other)) : null;
      return out;
    };
    usageShare.data = { week: sum(week), five: sum(now - 5 * 36e5), at: now };
  } finally { usageShare.busy = false; }
}

/** Windows: the talk key works from any program (platform.startHotkey); a press brings the window up and listens. */
let hotkeyHelper = null;
function armHotkey(context, api) {
  if (hotkeyHelper) { hotkeyHelper.stop(); hotkeyHelper = null; }
  if (!platform.WIN) return;
  const key = context.globalState.get('moopi.hotkey') === undefined ? 'Ctrl+Alt+M' : String(context.globalState.get('moopi.hotkey') || '');
  if (!key) return;
  hotkeyHelper = platform.startHotkey(key, () => { platform.activateWindow('MOOPI Desktop'); assistant.talk(assistantContext(context, api)).catch((e) => reportError(context, api, 'hotkey', e)); });
}

/** The morning briefing, spoken once a day when MOOPI Desktop comes up (after 06:00, if there is one for today). */
async function speakBriefing(context, api) {
  if (!api.token || context.globalState.get('moopi.briefingAloud') === false) return;
  const today = new Date().toISOString().slice(0, 10);
  if (new Date().getHours() < 6 || context.globalState.get('moopi.briefingSpokenOn') === today) return;
  try {
    const d = await api.get('/today');
    const b = d && d.briefing;
    if (!b || !b.is_today || !b.text) return;
    await context.globalState.update('moopi.briefingSpokenOn', today);
    assistant.report(assistantContext(context, api), 'briefing', `${t('briefing_title')}: ${String(b.text).slice(0, 1500)}`, null, true);
  } catch (e) { noteError('briefing', e); }
}

/** One MOOPI on a computer (owner, 08.11.2026): the Store's copy finds a copy installed earlier from the site and
 *  offers to remove it, once a day at most; the site copy's own uninstaller runs, so the person confirms it there. */
async function offerToRemoveSiteCopy(context) {
  const diagFile = path.join(require('os').homedir(), '.moopi-desktop', 'diag-sitecopy.json');
  const diag = (o) => { try { if (fs.existsSync(diagFile)) fs.writeFileSync(diagFile, JSON.stringify({ exec: process.execPath, fromStore: install.fromStore(), local: process.env.LOCALAPPDATA, ...o })); } catch (e) {} };
  diag({ step: 'start', copies: install.siteCopies() });
  if (process.platform !== 'win32' || !install.fromStore()) return;
  const copies = install.siteCopies();
  if (!copies.length) return;
  const asked = context.globalState.get('moopi.siteCopyAsked') || 0;
  if (Date.now() - asked < 24 * 3600 * 1000) return;
  await context.globalState.update('moopi.siteCopyAsked', Date.now());
  diag({ step: 'shown', copies });
  const pick = await vscode.window.showInformationMessage(t('dup_site'), t('dup_remove'), t('later'));
  if (pick !== t('dup_remove')) return;
  // The person has just answered; the uninstaller's own English "are you sure?" (with No preselected) is not asked again.
  for (const u of copies) require('child_process').spawn(u, ['/VERYSILENT', '/NORESTART'], { detached: true, stdio: 'ignore' }).unref();
}

/** Claude's panel, wherever Claude Code has put it: the side bar on the right, or a tab beside MOOPI. */
async function closeClaudePanel() {
  await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar').then(undefined, () => {});
  for (const g of vscode.window.tabGroups.all) for (const tab of g.tabs) {
    const type = tab.input && tab.input.viewType;
    if (type && /claude/i.test(String(type))) await vscode.window.tabGroups.close(tab).then(undefined, () => {});
  }
}
/** @param again the panel comes back as it was left: Claude, already in its place, has asked what it asks by then. */
async function setClaudePanel(context, api, open, again = false) {
  await context.globalState.update('moopi.claudePanel', !!open);
  if (!open) return closeClaudePanel();
  if (await ensureClaude(context, api)) { await openClaude({ explained: again }); if (appPanel) appPanel.reveal(vscode.ViewColumn.One, true); }
}

let appCtx = null;
function activate(context) {
  const api = new Api(context);
  errorApi = api; errorExt = String(context.extension.packageJSON.version || '');
  takeHeldLogs(context);
  appCtx = { context, api };
  panels = ['bugun', 'tasdiqlar', 'fayllar'].map((id) => new Panel(id, api, context));
  for (const p of panels) context.subscriptions.push(vscode.window.registerWebviewViewProvider('moopi.' + p.id, p, { webviewOptions: { retainContextWhenHidden: true } }));
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  status.command = 'moopi.signIn';
  context.subscriptions.push(status);
  const claudeBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 200);
  claudeBar.text = '$(comment-discussion) Claude'; claudeBar.tooltip = t('claude_toggle'); claudeBar.command = 'moopi.toggleClaude'; claudeBar.show();
  context.subscriptions.push(claudeBar);
  modelState.bar = claudeBar;
  const showStatus = () => { status.text = api.me ? `$(account) MOOPI · ${api.me.name || api.me.email || ''}` : '$(account) MOOPI'; status.show(); };
  context.subscriptions.push(api.onChange(() => { showStatus(); refreshAll(); }));
  assistant.init(() => assistantContext(context, api), context);
  context.subscriptions.push(
    vscode.commands.registerCommand('moopi.signIn', () => vscode.commands.executeCommand('moopi.bugun.focus')),
    vscode.commands.registerCommand('moopi.signOut', async () => { await api.signOut(); vscode.window.showInformationMessage(t('signed_out')); }),
    vscode.commands.registerCommand('moopi.refresh', () => refreshAll()),
    vscode.commands.registerCommand('moopi.openClaude', () => openClaude()),
    vscode.commands.registerCommand('moopi.toggleClaude', () => setClaudePanel(context, api, !context.globalState.get('moopi.claudePanel'))),
    vscode.commands.registerCommand('moopi.sendLogs', () => sendLogs(context, api, 'user', false)),
    vscode.commands.registerCommand('moopi.voiceToggle', () => setVoice(context, !voice.on)),
    vscode.commands.registerCommand('moopi.dictate', () => toggleDictation(context, api)),
    vscode.commands.registerCommand('moopi.checkUpdate', () => checkUpdate(context, api, true)),
    vscode.commands.registerCommand('moopi.talk', () => assistant.talk(assistantContext(context, api))),
    vscode.commands.registerCommand('moopi.assistant', () => assistant.open(assistantContext(context, api), true)),
    vscode.commands.registerCommand('moopi.voiceChat', () => assistant.openBig(assistantContext(context, api))),
    vscode.commands.registerCommand('moopi.assistantNew', () => assistant.newConversation(assistantContext(context, api))),
    vscode.commands.registerCommand('moopi.assistantStop', () => assistant.stop(assistantContext(context, api))),
    vscode.commands.registerCommand('moopi.usage', () => assistant.usage(assistantContext(context, api))),
    vscode.commands.registerCommand('moopi.askScreen', () => assistant.askScreen(assistantContext(context, api))),
    vscode.commands.registerCommand('moopi.askClipboard', () => assistant.askClipboard(assistantContext(context, api))),
  );
  registerUri(context, api);
  // Answers read aloud unless switched off (owner's rule 05.11: everything on; the app's Desktop section has the switch).
  voice.on = context.globalState.get('moopi.voice') === undefined ? true : !!context.globalState.get('moopi.voice');
  voice.api = api;
  startVoiceWatch(context, api);
  // Once, after the first sign-in: the three things to know, and whether answers should be read aloud.
  context.subscriptions.push(api.onChange(async () => {
    if (!api.token || context.globalState.get('moopi.welcomed')) return;
    await context.globalState.update('moopi.welcomed', true);
    await context.globalState.update('moopi.firstSeenAt', Date.now());
    vscode.window.showInformationMessage(t('tips'), t('ok'));
    // One thing at a time for someone new (owner, 09.11.2026): three notices at once on the first screen was too much.
    setTimeout(async () => {
      const pick = await vscode.window.showInformationMessage(t('voice_ask'), t('yes'), t('no'));
      if (pick === t('yes')) setVoice(context, true);
    }, 10 * 60 * 1000);
  }));
  process.on('unhandledRejection', (e) => reportError(context, api, 'unhandledRejection', e));
  context.subscriptions.push(vscode.commands.registerCommand('moopi.openApp', () => openApp(context, api)));
  context.subscriptions.push(vscode.commands.registerCommand('moopi.reloadApp', () => { if (appPanel) appPanel.webview.postMessage({ reload: true }); else openApp(context, api); }));
  (async () => {
    await starterDone();
    await api.load(); showStatus();
    await applyLayout(context).catch((e) => noteError('layout', e));
    if (!(await prepareWorkspace(context, api))) return; // the window reloads with ~/MOOPI open
    setTimeout(() => offerToRemoveSiteCopy(context).catch((e) => noteError('siteCopy', e)), 12000);
    startMemory(context, api).catch((e) => noteError('memory', e));
    startStart(context, api);
    startMorning(context, api);
    startClaudeAccount(context, api);
    setTimeout(() => lookAtModel(context, api), 15000);
    context.subscriptions.push(vscode.window.onDidChangeWindowState((st) => { if (st.focused) lookAtModel(context, api); }));
    try { await vscode.commands.executeCommand('workbench.action.closeSidebar'); } catch (e) {}
    openApp(context, api);
    try { await vscode.commands.executeCommand('workbench.action.joinAllGroups'); } catch (e) {} // an empty group left by an older version

    ping(context, api).catch(() => {});
    context.subscriptions.push(api.onChange(() => { if (api.token) { pingedAt = 0; ping(context, api).catch(() => {}); } }));
    setTimeout(() => checkUpdate(context, api, false, true), 20000);
    watch.start(context, assistantContext(context, api));
    armHotkey(context, api);
    // Windows: the recorder is made ready once the window has come up, so a recording starts at the tap. One
    // that failed here with this version is not tried again: recordings then go the old way.
    const version = String(context.extension.packageJSON.version || '');
    platform.configureWarm({ failedBefore: context.globalState.get('moopi.warmRecorderFailed') === version,
      onFailed: () => { context.globalState.update('moopi.warmRecorderFailed', version); } });
    setTimeout(() => platform.warmRecorder(), 8000);
    context.subscriptions.push({ dispose: () => { watch.stop(); if (hotkeyHelper) hotkeyHelper.stop(); platform.stopWarmRecorder(); } });
    setTimeout(() => speakBriefing(context, api), 12000);
    context.subscriptions.push(api.onChange(() => { if (api.token) setTimeout(() => speakBriefing(context, api), 5000); }));
    const updates = setInterval(() => checkUpdate(context, api, false), 6 * 3600 * 1000);
    context.subscriptions.push({ dispose: () => clearInterval(updates) });
    try { await vscode.commands.executeCommand('workbench.action.lockEditorGroup'); } catch (e) {}
    // Claude's panel (owner, 09.11.2026: "xoxlasa yopib qoysin, xoxlasa qayta ochib bilsin"): opened by itself once, for
    // an account on its own Claude (own billing, no API key); after that it is the person's: "Claude" in the status bar
    // opens and closes it for everyone, and the next start shows it the way it was left.
    const claudeOnce = async () => {
      if (context.globalState.get('moopi.claudeOnce') || !morning.onSubscription(api.me)) return;
      await context.globalState.update('moopi.claudeOnce', true);
      await setClaudePanel(context, api, true);
    };
    setTimeout(() => { if (context.globalState.get('moopi.claudePanel')) setClaudePanel(context, api, true, true).catch((e) => noteError('claudePanel', e)); else closeClaudePanel().catch(() => {}); }, 2500);
    setTimeout(claudeOnce, 3000);
    context.subscriptions.push(api.onChange(() => setTimeout(claudeOnce, 2500)));
  })();
  // Refresh the panels now and then while the window is open; watch MOOPI for new approvals and notes.
  const timer = setInterval(() => { if (api.token) refreshAll(); }, 120000);
  watchTimer = setInterval(() => watchMoopi(context, api), 60000);
  startSync(context, api);
  setTimeout(() => watchMoopi(context, api), 15000);
  setTimeout(() => sweepTranscripts(context, api), 30000);
  setTimeout(() => scanUsage(context).then(() => sendState(context, api)).catch((e) => noteError('usage', e)), 45000);
  const usageTimer = setInterval(() => scanUsage(context).then(() => sendState(context, api)).catch((e) => noteError('usage', e)), 15 * 60 * 1000);
  context.subscriptions.push({ dispose: () => clearInterval(usageTimer) });
  const sweeps = setInterval(() => sweepTranscripts(context, api), 600000);
  context.subscriptions.push({ dispose: () => clearInterval(sweeps) }, api.onChange(() => { if (api.token) setTimeout(() => sweepTranscripts(context, api), 8000); }));
  context.subscriptions.push({ dispose: () => { clearInterval(timer); clearInterval(watchTimer); } });
}
/** The window is closing or reloading: no voice outlives it. One person, 28.12.2026: a reading went on after the
 *  window had started afresh, beside the new start's and out of every Stop's reach (0.9.25). The player also ends
 *  by itself when this process is gone without a word (platform.play). */
function deactivate() { try { assistant.hush(); } catch (e) {} }
module.exports = { activate, deactivate, _test: { writeClaudeMd, turnsIn, heard, setVoice, voice, refreshStart, startFile, noteModel, lookAtModel, modelState, ping, giveFile, checkUpdate, uploadToMoopi, sendFile, filesToSend, wantsSync, temporaryName, prepareWorkspace, subscriptionNote, writeLocalSettings, parseTurn, refreshClaudeAccount, claudeAccountNow: () => claudeAccount, morningCheck,
  // errors and reports (test/errors.test.js)
  noteError, reportError, sendLogs, takeHeldLogs, logReports, ownErrors, setErrorApi: (api, version) => { errorApi = api; errorExt = version || ''; } } };
