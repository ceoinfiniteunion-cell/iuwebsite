// Redesign v3 — real case data for the home page (the desktop prototype only has placeholders «+00%»).
// Source: design/content/projects.json (texts of the current site) + the phone prototype's one-liners (i18n-mobile.js).
// shot = file stem in assets/img/portfolio (desktop screenshots) and assets/img/cases (phone screenshots, autoscroll).
export const CASES = [
  {
    name: 'Transfer Kharkiv', shot: 'transferkharkiv', url: 'https://transferkharkiv.com.ua',
    uk: { task: 'Міжміське таксі, яке клієнт обирає ще до дзвінка.', did: 'Сайт, SEO-сторінки під кожен маршрут, Google Ads.', metric: '8,4%', res: 'конверсія лендингу' },
    en: { task: 'An intercity taxi people choose before they even call.', did: 'Website, an SEO page per route, Google Ads.', metric: '8.4%', res: 'landing page conversion' },
  },
  {
    name: 'Parrot School', shot: 'parrotschool', url: 'https://parrotschool.com.ua',
    uk: { task: 'Школа англійської, з сайту якої батьки йдуть одразу на пробний урок.', did: 'Сайт + Telegram-бот для учнів, батьків і вчителів: розклад, оцінки, оплати.', metric: '~500', res: 'активних користувачів щодня' },
    en: { task: 'An English school whose site sends parents straight to a trial lesson.', did: 'Website + Telegram bot for students, parents and teachers: schedule, grades, payments.', metric: '~500', res: 'active users daily' },
  },
  {
    name: 'SHIMMER', shot: '', url: '',
    uk: { task: 'Адміністратор більше не дзвонить кожному клієнту «ви завтра будете?».', did: 'Telegram-бот, синхронізований з Altegio: запис, перенесення, нагадування.', metric: '', res: 'Звіт власнику щотижня, нагадування — автоматично.' },
    en: { task: 'The admin no longer calls every client to ask “are you coming tomorrow?”.', did: 'Telegram bot synced with Altegio: booking, rescheduling, reminders.', metric: '', res: 'Weekly owner report, reminders on autopilot.' },
  },
  {
    name: 'Studentik', shot: 'studentik', url: 'https://studentik.com.ua',
    uk: { task: 'Замовлення курсової за 2 хвилини, без переписок «а скільки коштуватиме?».', did: 'Сайт з живими цінами + бот з кабінетом студента і статусом оплати.', metric: '2 хв', res: 'на замовлення' },
    en: { task: 'Ordering a term paper in 2 minutes, without “how much will it cost?” chats.', did: 'Website with live prices + a bot with a student account and payment status.', metric: '2 min', res: 'to place an order' },
  },
  {
    name: 'Respect Car', shot: 'respectcar', url: 'https://respectcar.com.ua',
    uk: { task: 'Автосалон, який оновлює каталог з телефона.', did: 'Сайт-каталог + Telegram-бот: нове авто на сайті за хвилину.', metric: '1 хв', res: 'щоб додати авто' },
    en: { task: 'A car dealer that updates its catalogue from a phone.', did: 'Catalogue website + Telegram bot: a new car online in a minute.', metric: '1 min', res: 'to add a car' },
  },
  {
    name: 'Labro Biocore', shot: 'labrobiocore', url: 'https://labrobiocore.com.ua',
    uk: { task: 'Інтернет-магазин, який продає сам, поки ви займаєтесь продуктом.', did: 'Магазин з онлайн-оплатою, сповіщеннями в Telegram і трекінгом покупок з Meta Ads.', metric: '', res: 'Видно, яка реклама реально продає.' },
    en: { task: 'An online store that sells on its own while you work on the product.', did: 'Store with online payment, Telegram notifications and Meta Ads purchase tracking.', metric: '', res: 'You see which ads actually sell.' },
  },
  {
    name: 'Gym4Fit', shot: 'gym4fit', url: 'https://gym4fit.com.ua',
    uk: { task: 'Повний редизайн сайту з топу Google без втрати жодної позиції.', did: 'Переїзд з WordPress на сучасний стек, власна адмінка, SEO 1:1.', metric: '0', res: 'втрачених SEO-позицій' },
    en: { task: 'A full redesign of a top-ranking site without losing a single position.', did: 'Moved from WordPress to a modern stack, own admin panel, SEO kept 1:1.', metric: '0', res: 'SEO positions lost' },
  },
  {
    name: 'TRUE Bar', shot: 'truebar', url: 'https://truebar.com.ua',
    uk: { task: 'Сайт-візитка, після якого хочеться одразу забронювати стіл.', did: 'Дві локації, три мови (UA/RU/EN), локальне SEO.', metric: '3', res: 'мови сайту' },
    en: { task: 'A business-card site that makes you want to book a table right away.', did: 'Two locations, three languages (UA/RU/EN), local SEO.', metric: '3', res: 'site languages' },
  },
];

// home «Чотири факти» on desktop: the phone prototype's real facts (prompt «5-content-fix»: transfer to desktop too)
export const FACTS = {
  uk: [['10', 'проєктів у портфоліо', 'Сайти, боти й магазини, які працюють зараз.'], ['3 000+', 'користувачів бота KNEU', 'Telegram-бот для університету.'], ['8,4%', 'конверсія лендингу Transfer Kharkiv', 'Сторінки під маршрути + Google Ads.'], ['15 хв', 'відповідаємо в робочий час', 'Пишіть у Telegram або залиште заявку.']],
  en: [['10', 'projects in the portfolio', 'Websites, bots and stores that work right now.'], ['3,000+', 'KNEU bot users', 'A Telegram bot for a university.'], ['8.4%', 'Transfer Kharkiv landing conversion', 'Route pages + Google Ads.'], ['15 min', 'reply time in business hours', 'Message us on Telegram or leave a request.']],
};

// service card / footer links: prototype key srv.N → site page
export const SRV = {
  uk: { 1: '/services/websites/', 2: '/services/bots/', 3: '/services/platforms/', 4: '/services/google-ads/', 5: '/services/seo/', 6: '/services/meta-ads/', 7: '/services/websites-corporate/' },
  en: { 1: '/en/services/websites/', 2: '/en/services/bots/', 3: '/en/services/platforms/', 4: '/en/services/google-ads/', 5: '/en/services/seo/', 6: '/en/services/meta-ads/', 7: '/en/services/websites/' },
};
