'use strict';
/* Full dictionaries. Placeholders: {n}, {m}, {t}, {s}, {a}, {b}, {p}. "**x**" renders as <strong>x</strong> (escaped first → XSS-safe). */
window.I18N = {
  en: {
    tabAds: '📢 Ads', tabSub: '🔔 Subscribe',
    dailyTitle: '🎁 Daily Login Reward', dailyDesc: 'Claim your free reward every 24 hours!', dailyBtn: 'Claim Daily Reward',
    dailyIn: 'Available in: {t}', dailyClaimed: '🎉 +{n} ⭐ claimed!',
    adName: 'Ads #{n}', subName: 'Subscribe Channel #{n}',
    play: '▶ Play', join: '🔗 Join & Subscribe', claimAd: 'Watched & Claim', claimSub: 'Joined & Claim',
    wait: 'Wait ({s}s)', remaining: 'Remaining tasks: {n} / {m}', timeLeft: 'Time remaining: {t}',
    completed: '✅ Completed', soon: 'Coming soon',
    guideAd: '💡 Click Play, stay for 10 seconds, then claim your reward.',
    guideSub: '💡 Click Join, subscribe to the channel, come back and claim your reward.',
    opened: '⏳ In progress…', ready: '✅ You can now claim your reward!', claimed: '✅ Reward claimed (+{n} ⭐)',
    capTitle: '🔐 Security Verification', capDesc: 'Enter the code from the image to continue:', capBtn: 'Verify & Continue',
    guideAdClick: '💡 Press Play, stay 10 seconds AND tap "Visit advertiser" at least once. No click = half reward.',
    claimedHalf: '✅ Half reward claimed (+{n} ⭐) — you did not click the ad.',
    capReward: '🎉 Captcha solved: +{n} ⭐', capRewardHint: 'Solve it correctly to earn +{n} ⭐.',
    wonPending: '🎉 You won {n} ⭐! Watch a short ad to receive it.', spinClaimAd: '📺 Watch ad to claim {n} ⭐', spinClaimGo: '✅ Claim {n} ⭐',
    days: 'Days', hours: 'Hours', minutes: 'Minutes', leagueEnds: '⏳ Weekly league ends in:',
    refTitle: 'Invite Friends 🎁',
    refDesc: 'Invite friends with your link. When a friend watches **{n} tasks** you get **{b} ⭐**, plus **{p}% of their earnings**!',
    refCount: 'Invited friends: **{n}** (active: **{a}**)', copyBtn: 'Copy Invite Link', copied: '✅ Invite link copied!', refNoLink: 'Invite link is not available yet.',
    leagueTitle: '🏆 Weekly Leaderboard', leagueDesc: 'Top three users get rewards every 7 days!',
    yourRank: 'Your rank:', yourScore: 'Score:', leagueEmpty: 'No activity yet this week.', you: '(you)',
    wheelTitle: '🎡 Lucky ⭐ Wheel', wheelDesc: 'Earn {n} ⭐ to unlock a spin! Progress: {a} / {b} ⭐',
    spin: 'Spin Wheel', spinLocked: 'Spin Wheel (earn {n} ⭐ more)', spinAd: '⏳ Showing mandatory ad…', spinning: '🎡 Spinning…',
    won: '🎉 Congratulations! You won {n} ⭐!', lost: '😢 Nothing this time!',
    walletTitle: 'Withdraw ⭐ 💳', minWithdraw: 'Minimum withdrawal: **{n} ⭐**', balanceLabel: 'Balance:',
    amountLabel: 'Requested ⭐ amount:', payoutLabel: 'Payout type:', giftOption: '🎁 Receive as Gift', balanceOption: '⭐ Direct Balance',
    withdrawBtn: 'Submit Request', wdOk: '✅ Request for {n} ⭐ submitted!',
    st_pending: 'Pending', st_approved: 'Approved', st_rejected: 'Rejected',
    settingsTitle: '🌐 Language', language: 'Language', close: 'Close',
    navHome: 'Home', navRef: 'Referral', navLeague: 'League', navWheel: 'Wheel', navWallet: 'Wallet',
    openInTg: 'Please open this app inside Telegram.',
    e_UNAUTHORIZED: '❌ Authorization failed. Re-open the app from Telegram.', e_TOO_EARLY: '❌ Too early, please wait a moment.',
    e_LIMIT: '❌ You reached the limit for this task. Come back later.', e_NOT_MEMBER: '❌ We could not find you in the channel. Join first.',
    e_NOT_CONFIGURED: '❌ This task is not available right now.', e_RATE_LIMIT: '❌ Too many requests, slow down.',
    e_BAD_SESSION: '❌ Session invalid. Press Play again.', e_EXPIRED: '❌ Session expired. Press Play again.',
    e_NOT_CONFIRMED: '❌ The ad has not been confirmed yet. Finish it and try again.', e_ALREADY_DONE: '❌ Already completed.',
    e_BANNED: '❌ This account is restricted.', e_DEVICE_LIMIT: '❌ Only one account is allowed per device.',
    e_MIN_WITHDRAW: '❌ Minimum withdrawal is 25 ⭐.', e_INSUFFICIENT: '❌ Your balance is not enough.',
    e_BAD_AMOUNT: '❌ Invalid amount.', e_TOO_MANY_PENDING: '❌ You already have pending requests.',
    e_CAPTCHA_WRONG: '❌ Wrong code, try again.', e_NOT_READY: '❌ Spin is locked until you earn more ⭐.',
    e_TG_ERROR: '❌ Could not verify with Telegram, try again.', e_NETWORK: '❌ Network error, try again.', e_UNKNOWN: '❌ Something went wrong.',
    e_PENDING_PRIZE: '❌ Claim your pending wheel prize first.',
    e_NOT_FOUND: '❌ Not found.', e_BAD_TASK: '❌ Unknown task.',
  },
  fa: {
    tabAds: '📢 تبلیغات', tabSub: '🔔 سابسکرایب',
    dailyTitle: '🎁 پاداش ورود روزانه', dailyDesc: 'هر ۲۴ ساعت یک‌بار پاداش رایگان خود را دریافت کنید!', dailyBtn: 'دریافت پاداش روزانه',
    dailyIn: 'قابل دریافت تا: {t}', dailyClaimed: '🎉 +{n} ⭐ دریافت شد!',
    adName: 'تبلیغات شماره {n}', subName: 'عضویت کانال شماره {n}',
    play: '▶ پخش', join: '🔗 عضویت در کانال', claimAd: 'دیدم و دریافت پاداش', claimSub: 'عضو شدم و دریافت پاداش',
    wait: 'صبر کنید ({s} ثانیه)', remaining: 'تسک‌های باقی‌مانده: {n} / {m}', timeLeft: 'زمان باقی‌مانده: {t}',
    completed: '✅ انجام شد', soon: 'به‌زودی',
    guideAd: '💡 روی پخش کلیک کنید، ۱۰ ثانیه صبر کنید و سپس پاداش خود را دریافت کنید.',
    guideSub: '💡 روی عضویت کلیک کنید، در کانال عضو شوید، برگردید و پاداش را دریافت کنید.',
    opened: '⏳ در حال انجام…', ready: '✅ اکنون می‌توانید پاداش را دریافت کنید!', claimed: '✅ پاداش دریافت شد (+{n} ⭐)',
    capTitle: '🔐 تایید امنیتی', capDesc: 'برای ادامه، کد داخل تصویر را وارد کنید:', capBtn: 'تایید و ادامه',
    guideAdClick: '💡 روی پخش بزنید، ۱۰ ثانیه بمانید و حداقل یک‌بار روی «مشاهده تبلیغ‌دهنده» کلیک کنید. بدون کلیک فقط نصف پاداش را می‌گیرید.',
    claimedHalf: '✅ نصف پاداش دریافت شد (+{n} ⭐) — روی تبلیغ کلیک نکردید.',
    capReward: '🎉 کپچا درست حل شد: +{n} ⭐', capRewardHint: 'با حل درست کد، {n} ⭐ جایزه می‌گیرید.',
    wonPending: '🎉 برنده {n} ⭐ شدید! برای دریافت آن یک تبلیغ کوتاه ببینید.', spinClaimAd: '📺 دیدن تبلیغ و دریافت {n} ⭐', spinClaimGo: '✅ دریافت {n} ⭐',
    days: 'روز', hours: 'ساعت', minutes: 'دقیقه', leagueEnds: '⏳ زمان باقی‌مانده تا پایان لیگ هفتگی:',
    refTitle: 'دعوت از دوستان 🎁',
    refDesc: 'دوستانتان را با لینک اختصاصی دعوت کنید. وقتی دوستتان **{n} تسک** ببیند **{b} ⭐** می‌گیرید و علاوه بر آن **{p}٪ از درآمد او** هم به شما می‌رسد!',
    refCount: 'دوستان دعوت‌شده: **{n}** (فعال: **{a}**)', copyBtn: 'کپی لینک دعوت', copied: '✅ لینک دعوت کپی شد!', refNoLink: 'لینک دعوت هنوز در دسترس نیست.',
    leagueTitle: '🏆 لیگ برترین‌های هفته', leagueDesc: 'سه نفر برتر هر ۷ روز جایزه می‌گیرند!',
    yourRank: 'رتبه شما:', yourScore: 'امتیاز:', leagueEmpty: 'این هفته هنوز فعالیتی ثبت نشده.', you: '(شما)',
    wheelTitle: '🎡 گردونه شانس ⭐', wheelDesc: 'با کسب {n} ⭐ جدید گردونه فعال می‌شود! پیشرفت: {a} / {b} ⭐',
    spin: 'چرخش گردونه', spinLocked: 'چرخش گردونه ({n} ⭐ دیگر کسب کنید)', spinAd: '⏳ در حال نمایش تبلیغ اجباری…', spinning: '🎡 در حال چرخش…',
    won: '🎉 تبریک! برنده {n} ⭐ شدید!', lost: '😢 این بار پوچ شد!',
    walletTitle: 'برداشت ⭐ 💳', minWithdraw: 'حداقل برداشت: **{n} ⭐**', balanceLabel: 'موجودی:',
    amountLabel: 'مقدار ⭐ درخواستی:', payoutLabel: 'نوع دریافت:', giftOption: '🎁 دریافت به‌صورت گیفت', balanceOption: '⭐ واریز مستقیم به حساب تلگرام',
    withdrawBtn: 'ثبت درخواست برداشت', wdOk: '✅ درخواست برداشت {n} ⭐ ثبت شد!',
    st_pending: 'در انتظار', st_approved: 'تایید شد', st_rejected: 'رد شد',
    settingsTitle: '🌐 زبان / Language', language: 'زبان', close: 'بستن',
    navHome: 'خانه', navRef: 'زیرمجموعه', navLeague: 'لیگ', navWheel: 'گردونه', navWallet: 'کیف پول',
    openInTg: 'لطفاً برنامه را از داخل تلگرام باز کنید.',
    e_UNAUTHORIZED: '❌ احراز هویت ناموفق بود. برنامه را دوباره از تلگرام باز کنید.', e_TOO_EARLY: '❌ زود است، کمی صبر کنید.',
    e_LIMIT: '❌ به سقف این تسک رسیده‌اید. بعداً برگردید.', e_NOT_MEMBER: '❌ عضویت شما در کانال تایید نشد. ابتدا عضو شوید.',
    e_NOT_CONFIGURED: '❌ این تسک فعلاً در دسترس نیست.', e_RATE_LIMIT: '❌ درخواست‌ها زیاد است، کمی آهسته‌تر.',
    e_BAD_SESSION: '❌ نشست نامعتبر است. دوباره پخش را بزنید.', e_EXPIRED: '❌ نشست منقضی شد. دوباره پخش را بزنید.',
    e_NOT_CONFIRMED: '❌ هنوز تایید تبلیغ دریافت نشده. تبلیغ را کامل کنید و دوباره تلاش کنید.', e_ALREADY_DONE: '❌ قبلاً انجام شده است.',
    e_BANNED: '❌ این حساب محدود شده است.', e_DEVICE_LIMIT: '❌ در هر دستگاه فقط یک حساب مجاز است.',
    e_MIN_WITHDRAW: '❌ حداقل برداشت ۲۵ ⭐ است.', e_INSUFFICIENT: '❌ موجودی کافی نیست.',
    e_BAD_AMOUNT: '❌ مقدار نامعتبر است.', e_TOO_MANY_PENDING: '❌ درخواست‌های در انتظار دارید.',
    e_CAPTCHA_WRONG: '❌ کد اشتباه است، دوباره تلاش کنید.', e_NOT_READY: '❌ گردونه تا کسب ⭐ بیشتر قفل است.',
    e_TG_ERROR: '❌ بررسی با تلگرام ناموفق بود، دوباره تلاش کنید.', e_NETWORK: '❌ خطای شبکه، دوباره تلاش کنید.', e_UNKNOWN: '❌ مشکلی پیش آمد.',
    e_PENDING_PRIZE: '❌ ابتدا جایزه‌ی گردونه‌ی قبلی را دریافت کنید.',
    e_NOT_FOUND: '❌ پیدا نشد.', e_BAD_TASK: '❌ تسک نامشخص.',
  },
  ar: {
    tabAds: '📢 الإعلانات', tabSub: '🔔 الاشتراكات',
    dailyTitle: '🎁 مكافأة الدخول اليومية', dailyDesc: 'احصل على مكافأتك المجانية كل 24 ساعة!', dailyBtn: 'استلام المكافأة اليومية',
    dailyIn: 'متاحة بعد: {t}', dailyClaimed: '🎉 تم استلام +{n} ⭐!',
    adName: 'إعلان رقم {n}', subName: 'اشتراك القناة رقم {n}',
    play: '▶ تشغيل', join: '🔗 انضمام واشتراك', claimAd: 'شاهدت واستلم', claimSub: 'اشتركت واستلم',
    wait: 'انتظر ({s} ث)', remaining: 'المهام المتبقية: {n} / {m}', timeLeft: 'الوقت المتبقي: {t}',
    completed: '✅ تم', soon: 'قريباً',
    guideAd: '💡 اضغط تشغيل وابقَ 10 ثوانٍ ثم استلم مكافأتك.',
    guideSub: '💡 اضغط انضمام واشترك في القناة ثم عد واستلم مكافأتك.',
    opened: '⏳ قيد التنفيذ…', ready: '✅ يمكنك الآن استلام المكافأة!', claimed: '✅ تم استلام المكافأة (+{n} ⭐)',
    capTitle: '🔐 التحقق الأمني', capDesc: 'أدخل الرمز الظاهر في الصورة للمتابعة:', capBtn: 'تحقق ومتابعة',
    guideAdClick: '💡 اضغط تشغيل وابقَ 10 ثوانٍ واضغط «زيارة المعلن» مرة واحدة على الأقل. بدون نقر تحصل على نصف المكافأة.',
    claimedHalf: '✅ تم استلام نصف المكافأة (+{n} ⭐) — لم تنقر على الإعلان.',
    capReward: '🎉 تم حل الكابتشا: +{n} ⭐', capRewardHint: 'حلّه بشكل صحيح لتربح +{n} ⭐.',
    wonPending: '🎉 ربحت {n} ⭐! شاهد إعلاناً قصيراً لاستلامها.', spinClaimAd: '📺 شاهد إعلاناً لاستلام {n} ⭐', spinClaimGo: '✅ استلم {n} ⭐',
    days: 'أيام', hours: 'ساعات', minutes: 'دقائق', leagueEnds: '⏳ ينتهي الدوري الأسبوعي خلال:',
    refTitle: 'دعوة الأصدقاء 🎁',
    refDesc: 'ادعُ أصدقاءك برابطك. عندما يشاهد صديقك **{n} مهام** تحصل على **{b} ⭐** إضافةً إلى **{p}٪ من أرباحه**!',
    refCount: 'الأصدقاء المدعوون: **{n}** (النشطون: **{a}**)', copyBtn: 'نسخ رابط الدعوة', copied: '✅ تم نسخ رابط الدعوة!', refNoLink: 'رابط الدعوة غير متاح بعد.',
    leagueTitle: '🏆 لوحة المتصدرين الأسبوعية', leagueDesc: 'يحصل أفضل ثلاثة مستخدمين على جوائز كل 7 أيام!',
    yourRank: 'ترتيبك:', yourScore: 'النقاط:', leagueEmpty: 'لا يوجد نشاط هذا الأسبوع بعد.', you: '(أنت)',
    wheelTitle: '🎡 عجلة الحظ ⭐', wheelDesc: 'اكسب {n} ⭐ لفتح العجلة! التقدم: {a} / {b} ⭐',
    spin: 'تدوير العجلة', spinLocked: 'تدوير العجلة (اكسب {n} ⭐ إضافية)', spinAd: '⏳ جارٍ عرض إعلان إلزامي…', spinning: '🎡 جارٍ التدوير…',
    won: '🎉 مبروك! ربحت {n} ⭐!', lost: '😢 لا شيء هذه المرة!',
    walletTitle: 'سحب ⭐ 💳', minWithdraw: 'الحد الأدنى للسحب: **{n} ⭐**', balanceLabel: 'الرصيد:',
    amountLabel: 'كمية ⭐ المطلوبة:', payoutLabel: 'نوع الاستلام:', giftOption: '🎁 استلام كهدية', balanceOption: '⭐ تحويل مباشر إلى حساب تيليجرام',
    withdrawBtn: 'إرسال طلب السحب', wdOk: '✅ تم إرسال طلب سحب {n} ⭐!',
    st_pending: 'قيد الانتظار', st_approved: 'تمت الموافقة', st_rejected: 'مرفوض',
    settingsTitle: '🌐 اللغة', language: 'اللغة', close: 'إغلاق',
    navHome: 'الرئيسية', navRef: 'الإحالة', navLeague: 'الدوري', navWheel: 'العجلة', navWallet: 'المحفظة',
    openInTg: 'يرجى فتح التطبيق من داخل تيليجرام.',
    e_UNAUTHORIZED: '❌ فشل التحقق. أعد فتح التطبيق من تيليجرام.', e_TOO_EARLY: '❌ مبكر جداً، انتظر قليلاً.',
    e_LIMIT: '❌ وصلت إلى حد هذه المهمة. عد لاحقاً.', e_NOT_MEMBER: '❌ لم نجدك في القناة. اشترك أولاً.',
    e_NOT_CONFIGURED: '❌ هذه المهمة غير متاحة حالياً.', e_RATE_LIMIT: '❌ طلبات كثيرة، أبطئ قليلاً.',
    e_BAD_SESSION: '❌ جلسة غير صالحة. اضغط تشغيل مجدداً.', e_EXPIRED: '❌ انتهت الجلسة. اضغط تشغيل مجدداً.',
    e_NOT_CONFIRMED: '❌ لم يتم تأكيد الإعلان بعد. أكمله وحاول مجدداً.', e_ALREADY_DONE: '❌ تم إنجازها مسبقاً.',
    e_BANNED: '❌ هذا الحساب مقيّد.', e_DEVICE_LIMIT: '❌ يُسمح بحساب واحد فقط لكل جهاز.',
    e_MIN_WITHDRAW: '❌ الحد الأدنى للسحب 25 ⭐.', e_INSUFFICIENT: '❌ رصيدك غير كافٍ.',
    e_BAD_AMOUNT: '❌ مبلغ غير صالح.', e_TOO_MANY_PENDING: '❌ لديك طلبات قيد الانتظار.',
    e_CAPTCHA_WRONG: '❌ رمز خاطئ، حاول مجدداً.', e_NOT_READY: '❌ العجلة مقفلة حتى تكسب المزيد من ⭐.',
    e_TG_ERROR: '❌ تعذر التحقق عبر تيليجرام، حاول مجدداً.', e_NETWORK: '❌ خطأ في الشبكة، حاول مجدداً.', e_UNKNOWN: '❌ حدث خطأ ما.',
    e_PENDING_PRIZE: '❌ استلم جائزة العجلة المعلقة أولاً.',
    e_NOT_FOUND: '❌ غير موجود.', e_BAD_TASK: '❌ مهمة غير معروفة.',
  },
  ru: {
    tabAds: '📢 Реклама', tabSub: '🔔 Подписки',
    dailyTitle: '🎁 Ежедневный бонус', dailyDesc: 'Получайте бесплатный бонус каждые 24 часа!', dailyBtn: 'Получить бонус',
    dailyIn: 'Доступно через: {t}', dailyClaimed: '🎉 +{n} ⭐ получено!',
    adName: 'Реклама №{n}', subName: 'Канал №{n}',
    play: '▶ Смотреть', join: '🔗 Подписаться', claimAd: 'Просмотрено, получить', claimSub: 'Подписан, получить',
    wait: 'Ждите ({s} с)', remaining: 'Осталось заданий: {n} / {m}', timeLeft: 'Осталось времени: {t}',
    completed: '✅ Выполнено', soon: 'Скоро',
    guideAd: '💡 Нажмите «Смотреть», подождите 10 секунд и получите награду.',
    guideSub: '💡 Нажмите «Подписаться», подпишитесь на канал, вернитесь и получите награду.',
    opened: '⏳ В процессе…', ready: '✅ Теперь можно получить награду!', claimed: '✅ Награда получена (+{n} ⭐)',
    capTitle: '🔐 Проверка безопасности', capDesc: 'Введите код с картинки:', capBtn: 'Подтвердить',
    guideAdClick: '💡 Нажмите «Смотреть», подождите 10 секунд И хотя бы раз нажмите «Перейти к рекламодателю». Без клика — половина награды.',
    claimedHalf: '✅ Получена половина награды (+{n} ⭐) — вы не кликнули по рекламе.',
    capReward: '🎉 Капча решена: +{n} ⭐', capRewardHint: 'Решите верно и получите +{n} ⭐.',
    wonPending: '🎉 Вы выиграли {n} ⭐! Посмотрите короткую рекламу, чтобы получить приз.', spinClaimAd: '📺 Смотреть рекламу и получить {n} ⭐', spinClaimGo: '✅ Получить {n} ⭐',
    days: 'Дней', hours: 'Часов', minutes: 'Минут', leagueEnds: '⏳ Недельная лига закончится через:',
    refTitle: 'Пригласить друзей 🎁',
    refDesc: 'Приглашайте друзей по ссылке. Когда друг посмотрит **{n} заданий**, вы получите **{b} ⭐** и **{p}% его заработка**!',
    refCount: 'Приглашено друзей: **{n}** (активных: **{a}**)', copyBtn: 'Копировать ссылку', copied: '✅ Ссылка скопирована!', refNoLink: 'Ссылка пока недоступна.',
    leagueTitle: '🏆 Лига недели', leagueDesc: 'Топ-3 получают призы каждые 7 дней!',
    yourRank: 'Ваш ранг:', yourScore: 'Очки:', leagueEmpty: 'На этой неделе пока нет активности.', you: '(вы)',
    wheelTitle: '🎡 Колесо удачи ⭐', wheelDesc: 'Заработайте {n} ⭐, чтобы открыть вращение! Прогресс: {a} / {b} ⭐',
    spin: 'Крутить колесо', spinLocked: 'Колесо (ещё {n} ⭐)', spinAd: '⏳ Показ обязательной рекламы…', spinning: '🎡 Вращение…',
    won: '🎉 Поздравляем! Вы выиграли {n} ⭐!', lost: '😢 В этот раз ничего!',
    walletTitle: 'Вывод ⭐ 💳', minWithdraw: 'Минимум для вывода: **{n} ⭐**', balanceLabel: 'Баланс:',
    amountLabel: 'Сумма ⭐:', payoutLabel: 'Тип выплаты:', giftOption: '🎁 Подарок', balanceOption: '⭐ Перевод на аккаунт Telegram',
    withdrawBtn: 'Отправить заявку', wdOk: '✅ Заявка на {n} ⭐ отправлена!',
    st_pending: 'Ожидает', st_approved: 'Одобрено', st_rejected: 'Отклонено',
    settingsTitle: '🌐 Язык', language: 'Язык', close: 'Закрыть',
    navHome: 'Главная', navRef: 'Рефералы', navLeague: 'Лига', navWheel: 'Колесо', navWallet: 'Кошелёк',
    openInTg: 'Пожалуйста, откройте приложение внутри Telegram.',
    e_UNAUTHORIZED: '❌ Ошибка авторизации. Откройте приложение заново из Telegram.', e_TOO_EARLY: '❌ Слишком рано, подождите.',
    e_LIMIT: '❌ Лимит задания исчерпан. Возвращайтесь позже.', e_NOT_MEMBER: '❌ Вас нет в канале. Сначала подпишитесь.',
    e_NOT_CONFIGURED: '❌ Это задание сейчас недоступно.', e_RATE_LIMIT: '❌ Слишком много запросов.',
    e_BAD_SESSION: '❌ Сессия недействительна. Нажмите «Смотреть» снова.', e_EXPIRED: '❌ Сессия истекла. Нажмите «Смотреть» снова.',
    e_NOT_CONFIRMED: '❌ Реклама ещё не подтверждена. Досмотрите и повторите.', e_ALREADY_DONE: '❌ Уже выполнено.',
    e_BANNED: '❌ Аккаунт ограничен.', e_DEVICE_LIMIT: '❌ На одном устройстве разрешён один аккаунт.',
    e_MIN_WITHDRAW: '❌ Минимум для вывода — 25 ⭐.', e_INSUFFICIENT: '❌ Недостаточно средств.',
    e_BAD_AMOUNT: '❌ Неверная сумма.', e_TOO_MANY_PENDING: '❌ У вас уже есть ожидающие заявки.',
    e_CAPTCHA_WRONG: '❌ Неверный код, попробуйте снова.', e_NOT_READY: '❌ Колесо закрыто, заработайте больше ⭐.',
    e_TG_ERROR: '❌ Не удалось проверить через Telegram, повторите.', e_NETWORK: '❌ Ошибка сети, повторите.', e_UNKNOWN: '❌ Что-то пошло не так.',
    e_PENDING_PRIZE: '❌ Сначала получите прошлый приз колеса.',
    e_NOT_FOUND: '❌ Не найдено.', e_BAD_TASK: '❌ Неизвестное задание.',
  },
};

/* coins + lucky boxes */
Object.assign(window.I18N.en, {
    navLottery: 'Boxes', showAll: 'Show all', coinsUnit: '🪙', claimedCoins: '✅ Reward claimed (+{n} 🪙)', claimedHalfCoins: '✅ Half reward claimed (+{n} 🪙) — you did not click the ad.', coinTag: 'Coins',
    wonPendingCoins: '🎉 You won {n} 🪙! Watch a short ad to receive it.', spinClaimAdCoins: '📺 Watch ad to claim {n} 🪙', spinClaimGoCoins: '✅ Claim {n} 🪙', wonCoins: '🎉 Congratulations! You won {n} 🪙!',
    lotTitle: '🎁 Lucky Boxes', lotEnds: '⏳ Event ends in', lotLocked: '🔒 Pay to open the boxes', lotRare: 'Chance per box · the rarer, the more valuable', lotPick: 'Pick one of the nine boxes · all are identical', lotTap: 'Tap to continue',
    lotPrizes: 'Prizes (up to): 🥇 **{g} ⭐** · 🥈 **{s} ⭐** · 🥉 **{b} ⭐** — one winner per ticket type', lotUnlock: 'Open', lotPieces: '{a} of {b} pieces · {p}%', lotTickets: '{n} tickets',
    lotConvert: '🔄 Convert pieces', lotLast: '🏆 Last result', tadsTitle: 'Sponsored', tadsNote: 'Tap an ad to earn {n} 🪙 (limited per day)', terms: 'Terms & Privacy', lotNote: 'Prizes are drawn automatically when the event ends. Prize amounts grow with the number of boxes opened by everyone, up to the shown maximum. Winning is not guaranteed — play only for fun.',
    tier_gold: 'Gold', tier_silver: 'Silver', tier_bronze: 'Bronze', lotGot: 'You got a {t} piece!', lotConvertTitle: '🔄 Convert pieces', lotConvertRow: '{n} {a} pieces → 1 {b} piece', lotDoConvert: 'Convert', lotConverted: '✅ Converted: 1 {t} piece added.',
    lotLastTitle: '🏆 Last event result', lotNoLast: 'No finished event yet.', lotYouWon: '🎉 You won {n} ⭐ in the {t} draw!', lotConsol: 'Consolation for tickets that did not win: {n} ⭐', lotNothing: 'You had no complete ticket in that event.', lotNoWin: 'No prize for you this time.',
    lotPrizeOf: '{t} prize: {n} ⭐', lotSeed: 'Draw seed (anyone can verify it matches the hash published at the start):', lotEventEnded: 'The event has ended — the draw is running…',
    e_NO_COINS: '❌ Not enough coins.', e_PENDING_BOX: '❌ Pick one of the unlocked boxes first.', e_NO_BOX: '❌ No unlocked box.', e_EVENT_ENDED: '❌ The event has ended, the draw is running.', e_DAILY_LIMIT: '❌ Daily box limit reached.',
    e_ALL_CAPPED: '❌ You reached the ticket limit.', e_NOT_ENOUGH: '❌ Not enough pieces.', e_DISABLED: '❌ This feature is switched off.', e_FLAGGED: '❌ Not available for this account.', e_BAD_TIER: '❌ Invalid.',
});
Object.assign(window.I18N.fa, {
    navLottery: 'جعبه‌ها', showAll: 'نمایش همه', coinsUnit: '🪙', claimedCoins: '✅ پاداش دریافت شد (+{n} 🪙)', claimedHalfCoins: '✅ نصف پاداش دریافت شد (+{n} 🪙) — روی تبلیغ کلیک نکردید.', coinTag: 'سکه',
    wonPendingCoins: '🎉 برنده‌ی {n} 🪙 شدید! برای دریافت یک تبلیغ کوتاه ببینید.', spinClaimAdCoins: '📺 دیدن تبلیغ و دریافت {n} 🪙', spinClaimGoCoins: '✅ دریافت {n} 🪙', wonCoins: '🎉 تبریک! {n} 🪙 برنده شدید!',
    lotTitle: '🎁 جعبه‌های شانس', lotEnds: '⏳ پایان رویداد', lotLocked: '🔒 برای باز کردن جعبه‌ها پرداخت کنید', lotRare: 'شانس هر جعبه · هرچه کمیاب‌تر، ارزشمندتر', lotPick: 'یکی از نه جعبه را انتخاب کن · همه یکسان‌اند', lotTap: 'برای ادامه لمس کنید',
    lotPrizes: 'جایزه‌ها (تا سقف): 🥇 **{g} ⭐** · 🥈 **{s} ⭐** · 🥉 **{b} ⭐** — برای هر نوع بلیط یک برنده', lotUnlock: 'باز کردن', lotPieces: '{a} از {b} تکه · {p}٪', lotTickets: '{n} بلیط',
    lotConvert: '🔄 تبدیل تکه‌ها', lotLast: '🏆 نتیجه‌ی دوره‌ی قبل', tadsTitle: 'حامی', tadsNote: 'روی تبلیغ بزنید و {n} 🪙 بگیرید (محدود در روز)', terms: 'قوانین و حریم خصوصی', lotNote: 'جایزه‌ها پس از پایان رویداد به‌صورت خودکار قرعه‌کشی می‌شوند. مبلغ جایزه با تعداد جعبه‌هایی که همه باز می‌کنند بالا می‌رود، تا سقف نمایش‌داده‌شده. برنده‌شدن تضمینی نیست — فقط برای سرگرمی.',
    tier_gold: 'طلایی', tier_silver: 'نقره‌ای', tier_bronze: 'برنزی', lotGot: 'یک تکه‌ی {t} گرفتی!', lotConvertTitle: '🔄 تبدیل تکه‌ها', lotConvertRow: '{n} تکه‌ی {a} ← ۱ تکه‌ی {b}', lotDoConvert: 'تبدیل', lotConverted: '✅ تبدیل شد: یک تکه‌ی {t} اضافه شد.',
    lotLastTitle: '🏆 نتیجه‌ی آخرین رویداد', lotNoLast: 'هنوز رویدادی پایان نیافته است.', lotYouWon: '🎉 در قرعه‌کشی {t} برنده‌ی {n} ⭐ شدید!', lotConsol: 'جایزه‌ی تسلیت بلیط‌های برنده‌نشده: {n} ⭐', lotNothing: 'در آن رویداد بلیط کامل نداشتید.', lotNoWin: 'این بار جایزه‌ای نصیب شما نشد.',
    lotPrizeOf: 'جایزه‌ی {t}: {n} ⭐', lotSeed: 'مقدار seed قرعه‌کشی (هرکس می‌تواند تطابقش را با هش اعلام‌شده در ابتدای رویداد بسنجد):', lotEventEnded: 'رویداد تمام شد — قرعه‌کشی در حال انجام است…',
    e_NO_COINS: '❌ سکه‌ی کافی ندارید.', e_PENDING_BOX: '❌ ابتدا یکی از جعبه‌های باز را انتخاب کنید.', e_NO_BOX: '❌ جعبه‌ی بازی وجود ندارد.', e_EVENT_ENDED: '❌ رویداد تمام شده و قرعه‌کشی در حال انجام است.', e_DAILY_LIMIT: '❌ به سقف روزانه‌ی باز کردن جعبه رسیدید.',
    e_ALL_CAPPED: '❌ به سقف تعداد بلیط رسیدید.', e_NOT_ENOUGH: '❌ تکه‌ی کافی ندارید.', e_DISABLED: '❌ این بخش فعلاً غیرفعال است.', e_FLAGGED: '❌ برای این حساب در دسترس نیست.', e_BAD_TIER: '❌ نامعتبر.',
});
Object.assign(window.I18N.ar, {
    navLottery: 'الصناديق', showAll: 'عرض الكل', coinsUnit: '🪙', claimedCoins: '✅ تم استلام المكافأة (+{n} 🪙)', claimedHalfCoins: '✅ تم استلام نصف المكافأة (+{n} 🪙) — لم تضغط على الإعلان.', coinTag: 'عملات',
    wonPendingCoins: '🎉 ربحت {n} 🪙! شاهد إعلانًا قصيرًا لاستلامها.', spinClaimAdCoins: '📺 شاهد الإعلان لاستلام {n} 🪙', spinClaimGoCoins: '✅ استلام {n} 🪙', wonCoins: '🎉 مبروك! ربحت {n} 🪙!',
    lotTitle: '🎁 صناديق الحظ', lotEnds: '⏳ ينتهي الحدث خلال', lotLocked: '🔒 ادفع لفتح الصناديق', lotRare: 'فرصة كل صندوق · كلما كانت أندر كانت أثمن', lotPick: 'اختر أحد الصناديق التسعة · كلها متطابقة', lotTap: 'المس للمتابعة',
    lotPrizes: 'الجوائز (حتى): 🥇 **{g} ⭐** · 🥈 **{s} ⭐** · 🥉 **{b} ⭐** — فائز واحد لكل نوع تذكرة', lotUnlock: 'فتح', lotPieces: '{a} من {b} قطع · {p}٪', lotTickets: '{n} تذاكر',
    lotConvert: '🔄 تحويل القطع', lotLast: '🏆 النتيجة السابقة', tadsTitle: 'برعاية', tadsNote: 'اضغط على إعلان لتحصل على {n} 🪙 (محدود يوميًا)', terms: 'الشروط والخصوصية', lotNote: 'تُسحب الجوائز تلقائيًا عند انتهاء الحدث. تزداد قيمة الجوائز مع عدد الصناديق التي يفتحها الجميع حتى الحد الأقصى المعروض. الفوز غير مضمون — العب للمتعة فقط.',
    tier_gold: 'ذهبية', tier_silver: 'فضية', tier_bronze: 'برونزية', lotGot: 'حصلت على قطعة {t}!', lotConvertTitle: '🔄 تحويل القطع', lotConvertRow: '{n} قطع {a} ← قطعة {b} واحدة', lotDoConvert: 'تحويل', lotConverted: '✅ تم التحويل: أُضيفت قطعة {t}.',
    lotLastTitle: '🏆 نتيجة آخر حدث', lotNoLast: 'لا يوجد حدث منتهٍ بعد.', lotYouWon: '🎉 ربحت {n} ⭐ في سحب {t}!', lotConsol: 'جائزة تعزية للتذاكر غير الفائزة: {n} ⭐', lotNothing: 'لم تكن لديك تذكرة كاملة في ذلك الحدث.', lotNoWin: 'لا جائزة لك هذه المرة.',
    lotPrizeOf: 'جائزة {t}: {n} ⭐', lotSeed: 'بذرة السحب (يمكن للجميع التحقق من تطابقها مع الهاش المعلن في البداية):', lotEventEnded: 'انتهى الحدث — السحب جارٍ…',
    e_NO_COINS: '❌ لا تملك عملات كافية.', e_PENDING_BOX: '❌ اختر أولًا أحد الصناديق المفتوحة.', e_NO_BOX: '❌ لا يوجد صندوق مفتوح.', e_EVENT_ENDED: '❌ انتهى الحدث والسحب جارٍ.', e_DAILY_LIMIT: '❌ بلغت الحد اليومي للصناديق.',
    e_ALL_CAPPED: '❌ بلغت حد التذاكر.', e_NOT_ENOUGH: '❌ قطع غير كافية.', e_DISABLED: '❌ هذه الميزة متوقفة.', e_FLAGGED: '❌ غير متاح لهذا الحساب.', e_BAD_TIER: '❌ غير صالح.',
});
Object.assign(window.I18N.ru, {
    navLottery: 'Боксы', showAll: 'Показать все', coinsUnit: '🪙', claimedCoins: '✅ Награда получена (+{n} 🪙)', claimedHalfCoins: '✅ Получена половина награды (+{n} 🪙) — вы не нажали на рекламу.', coinTag: 'Монеты',
    wonPendingCoins: '🎉 Вы выиграли {n} 🪙! Посмотрите короткую рекламу, чтобы получить.', spinClaimAdCoins: '📺 Смотреть рекламу и получить {n} 🪙', spinClaimGoCoins: '✅ Получить {n} 🪙', wonCoins: '🎉 Поздравляем! Вы выиграли {n} 🪙!',
    lotTitle: '🎁 Счастливые боксы', lotEnds: '⏳ До конца события', lotLocked: '🔒 Заплатите, чтобы открыть боксы', lotRare: 'Шанс на бокс · чем реже, тем ценнее', lotPick: 'Выберите один из девяти боксов · все одинаковые', lotTap: 'Нажмите, чтобы продолжить',
    lotPrizes: 'Призы (до): 🥇 **{g} ⭐** · 🥈 **{s} ⭐** · 🥉 **{b} ⭐** — один победитель на тип билета', lotUnlock: 'Открыть', lotPieces: '{a} из {b} частей · {p}%', lotTickets: 'Билетов: {n}',
    lotConvert: '🔄 Обмен частей', lotLast: '🏆 Прошлый результат', tadsTitle: 'Спонсор', tadsNote: 'Нажмите на рекламу и получите {n} 🪙 (лимит в день)', terms: 'Условия и конфиденциальность', lotNote: 'Призы разыгрываются автоматически по окончании события. Размер призов растёт с числом открытых всеми боксов, до показанного максимума. Выигрыш не гарантирован — играйте для удовольствия.',
    tier_gold: 'Золотой', tier_silver: 'Серебряный', tier_bronze: 'Бронзовый', lotGot: 'Вы получили часть: {t}!', lotConvertTitle: '🔄 Обмен частей', lotConvertRow: '{n} частей ({a}) → 1 часть ({b})', lotDoConvert: 'Обменять', lotConverted: '✅ Обмен выполнен: добавлена часть {t}.',
    lotLastTitle: '🏆 Итог последнего события', lotNoLast: 'Завершённых событий пока нет.', lotYouWon: '🎉 Вы выиграли {n} ⭐ в розыгрыше {t}!', lotConsol: 'Утешительный приз за невыигравшие билеты: {n} ⭐', lotNothing: 'В том событии у вас не было полного билета.', lotNoWin: 'В этот раз приза нет.',
    lotPrizeOf: 'Приз {t}: {n} ⭐', lotSeed: 'Seed розыгрыша (можно проверить по хэшу, опубликованному в начале):', lotEventEnded: 'Событие завершено — идёт розыгрыш…',
    e_NO_COINS: '❌ Недостаточно монет.', e_PENDING_BOX: '❌ Сначала выберите один из открытых боксов.', e_NO_BOX: '❌ Нет открытого бокса.', e_EVENT_ENDED: '❌ Событие завершено, идёт розыгрыш.', e_DAILY_LIMIT: '❌ Достигнут дневной лимит боксов.',
    e_ALL_CAPPED: '❌ Достигнут лимит билетов.', e_NOT_ENOUGH: '❌ Недостаточно частей.', e_DISABLED: '❌ Функция отключена.', e_FLAGGED: '❌ Недоступно для этого аккаунта.', e_BAD_TIER: '❌ Неверно.',
});
Object.assign(window.I18N.en, {giftPick: 'Choose your gift:', e_BAD_GIFT: '❌ This gift is not available.',});
Object.assign(window.I18N.fa, {giftPick: 'گیفت مورد نظر خود را انتخاب کنید:', e_BAD_GIFT: '❌ این گیفت در دسترس نیست.',});
Object.assign(window.I18N.ar, {giftPick: 'اختر الهدية:', e_BAD_GIFT: '❌ هذه الهدية غير متاحة.',});
Object.assign(window.I18N.ru, {giftPick: 'Выберите подарок:', e_BAD_GIFT: '❌ Этот подарок недоступен.',});

Object.assign(window.I18N.en, {cryptoOption: '💎 Crypto (USDT)', cryptoNet: 'Network:', cryptoAddr: 'Wallet address:', cryptoUsd: '≈ {usd} USDT (minimum {min}, rate {rate}$ per ⭐)', e_BAD_ADDRESS: '❌ Check the wallet address.', e_BAD_NET: '❌ Choose a network.', e_MIN_CRYPTO: '❌ Below the minimum crypto withdrawal.', e_METHOD_OFF: '❌ This payout method is currently unavailable.'});
Object.assign(window.I18N.fa, {cryptoOption: '💎 ارز دیجیتال (USDT)', cryptoNet: 'شبکه:', cryptoAddr: 'آدرس کیف پول:', cryptoUsd: '≈ {usd} تتر (حداقل {min}، نرخ {rate}$ برای هر ⭐)', e_BAD_ADDRESS: '❌ آدرس کیف پول را بررسی کنید.', e_BAD_NET: '❌ شبکه را انتخاب کنید.', e_MIN_CRYPTO: '❌ کمتر از حداقل برداشت کریپتو است.', e_METHOD_OFF: '❌ این روش برداشت فعلاً در دسترس نیست.'});
Object.assign(window.I18N.ar, {cryptoOption: '💎 عملة رقمية (USDT)', cryptoNet: 'الشبكة:', cryptoAddr: 'عنوان المحفظة:', cryptoUsd: '≈ {usd} USDT (الحد الأدنى {min}، السعر {rate}$ لكل ⭐)', e_BAD_ADDRESS: '❌ تحقق من عنوان المحفظة.', e_BAD_NET: '❌ اختر الشبكة.', e_MIN_CRYPTO: '❌ أقل من الحد الأدنى للسحب بالعملات الرقمية.', e_METHOD_OFF: '❌ طريقة السحب هذه غير متاحة حالياً.'});
Object.assign(window.I18N.ru, {cryptoOption: '💎 Крипто (USDT)', cryptoNet: 'Сеть:', cryptoAddr: 'Адрес кошелька:', cryptoUsd: '≈ {usd} USDT (минимум {min}, курс {rate}$ за ⭐)', e_BAD_ADDRESS: '❌ Проверьте адрес кошелька.', e_BAD_NET: '❌ Выберите сеть.', e_MIN_CRYPTO: '❌ Ниже минимума для крипто-вывода.', e_METHOD_OFF: '❌ Этот способ вывода сейчас недоступен.'});
Object.assign(window.I18N.en, {helpBtn: '❓ Help & Support', contactSupport: '💬 Contact support', payEta: '⏱ Payouts are usually processed within {h} hours.', faq1q: 'How do I earn ⭐?', faq1a: 'Complete ad tasks, subscribe to channels, claim the daily reward, spin the wheel, open lucky boxes and invite friends. Everything you earn is added to your balance.', faq2q: 'What is the minimum withdrawal?', faq2a: 'The minimum is shown in the Wallet tab. You can withdraw as a Telegram gift, as Stars, or as crypto (USDT) when that method is enabled.', faq3q: 'How long does a payout take?', faq3a: 'Withdrawals are reviewed and sent manually, usually within {h} hours. You will get a bot message when it is approved.', faq4q: 'My withdrawal was rejected. What now?', faq4a: 'The ⭐ are returned to your balance automatically. Make sure you followed the rules (one account, no cheating) and contact support if you need details.', faq5q: 'What are 🪙 coins and lucky boxes?', faq5a: 'Coins are earned from sponsored ads. Spend them on lucky boxes; each box can give a ticket for the lottery prize pool. Rarer tickets give bigger prizes.', faq6q: 'Why was my account flagged or banned?', faq6a: 'Multiple accounts, fake activity or abusing referrals are not allowed. If you think it is a mistake, contact support.'});
Object.assign(window.I18N.fa, {helpBtn: '❓ راهنما و پشتیبانی', contactSupport: '💬 ارتباط با پشتیبانی', payEta: '⏱ پرداخت\u200cها معمولاً تا {h} ساعت انجام می\u200cشود.', faq1q: 'چطور ⭐ جمع کنم؟', faq1a: 'با انجام تسک\u200cهای تبلیغاتی، عضویت در کانال\u200cها، جایزه\u200cی روزانه، چرخ شانس، جعبه\u200cهای شانس و دعوت دوستان. هر چه کسب کنید به موجودی شما اضافه می\u200cشود.', faq2q: 'حداقل برداشت چقدر است؟', faq2a: 'حداقل مقدار در تب کیف پول نوشته شده است. می\u200cتوانید به\u200cصورت گیفت تلگرام، استارز یا (در صورت فعال بودن) کریپتو USDT برداشت کنید.', faq3q: 'پرداخت چقدر زمان می\u200cبرد؟', faq3a: 'برداشت\u200cها به\u200cصورت دستی بررسی و ارسال می\u200cشوند، معمولاً تا {h} ساعت. با تایید، ربات به شما پیام می\u200cدهد.', faq4q: 'برداشتم رد شد، چه کنم؟', faq4a: '⭐ خودکار به موجودی شما برمی\u200cگردد. مطمئن شوید قوانین (یک حساب، بدون تقلب) را رعایت کرده\u200cاید و برای جزئیات با پشتیبانی تماس بگیرید.', faq5q: 'سکه 🪙 و جعبه\u200cی شانس چیست؟', faq5a: 'سکه از تبلیغات حامی به دست می\u200cآید. با سکه جعبه باز می\u200cکنید و هر جعبه بلیت قرعه\u200cکشی می\u200cدهد. بلیت کمیاب\u200cتر جایزه\u200cی بزرگ\u200cتری دارد.', faq6q: 'چرا حسابم مشکوک یا مسدود شد؟', faq6a: 'چند حساب، فعالیت جعلی و سوءاستفاده از دعوت ممنوع است. اگر فکر می\u200cکنید اشتباه شده با پشتیبانی تماس بگیرید.'});
Object.assign(window.I18N.ar, {helpBtn: '❓ المساعدة والدعم', contactSupport: '💬 تواصل مع الدعم', payEta: '⏱ تتم معالجة المدفوعات عادةً خلال {h} ساعة.', faq1q: 'كيف أجمع ⭐؟', faq1a: 'أكمل مهام الإعلانات، اشترك في القنوات، استلم المكافأة اليومية، أدر العجلة، افتح الصناديق وادعُ أصدقاءك. كل ما تكسبه يضاف إلى رصيدك.', faq2q: 'ما الحد الأدنى للسحب؟', faq2a: 'الحد الأدنى معروض في تبويب المحفظة. يمكنك السحب كهدية تيليجرام أو نجوم أو عملات رقمية (USDT) عند تفعيلها.', faq3q: 'كم يستغرق الدفع؟', faq3a: 'تُراجع الطلبات وتُرسل يدوياً، عادةً خلال {h} ساعة. ستصلك رسالة من البوت عند الموافقة.', faq4q: 'تم رفض سحبي، ماذا أفعل؟', faq4a: 'تعود ⭐ إلى رصيدك تلقائياً. تأكد من التزامك بالقواعد وتواصل مع الدعم للتفاصيل.', faq5q: 'ما هي العملات 🪙 والصناديق؟', faq5a: 'تُكتسب العملات من الإعلانات الراعية. أنفقها لفتح الصناديق؛ كل صندوق قد يعطي تذكرة للجائزة. التذاكر الأندر تمنح جوائز أكبر.', faq6q: 'لماذا تم تعليق حسابي؟', faq6a: 'تعدد الحسابات والنشاط المزيف وإساءة استخدام الإحالات ممنوعة. إن كان خطأ تواصل مع الدعم.'});
Object.assign(window.I18N.ru, {helpBtn: '❓ Помощь и поддержка', contactSupport: '💬 Связаться с поддержкой', payEta: '⏱ Выплаты обычно обрабатываются в течение {h} ч.', faq1q: 'Как заработать ⭐?', faq1a: 'Выполняйте рекламные задания, подписывайтесь на каналы, забирайте ежедневную награду, крутите колесо, открывайте коробки и приглашайте друзей.', faq2q: 'Каков минимум для вывода?', faq2a: 'Минимум указан во вкладке «Кошелёк». Вывод возможен подарком Telegram, Stars или криптой (USDT), если способ включён.', faq3q: 'Сколько ждать выплату?', faq3a: 'Заявки проверяются и отправляются вручную, обычно в течение {h} ч. Бот пришлёт сообщение после одобрения.', faq4q: 'Вывод отклонён. Что делать?', faq4a: '⭐ автоматически вернутся на баланс. Убедитесь, что соблюдали правила, и напишите в поддержку.', faq5q: 'Что такое монеты 🪙 и коробки?', faq5a: 'Монеты начисляются за спонсорскую рекламу. Тратьте их на коробки; каждая даёт билет в призовой фонд. Редкие билеты — больше призы.', faq6q: 'Почему аккаунт заблокирован?', faq6a: 'Мультиаккаунты, фейковая активность и злоупотребление рефералами запрещены. Если это ошибка — напишите в поддержку.'});
Object.assign(window.I18N.en, {notifLabel: 'Bot reminders', streakLine: "🔥 {n}-day streak! Tomorrow's bonus: +{b} ⭐", streakStart: 'Claim every day in a row to build a 🔥 streak and earn bonus ⭐'});
Object.assign(window.I18N.fa, {notifLabel: 'اعلان\u200cهای ربات', streakLine: '🔥 زنجیره\u200cی {n} روزه! پاداش اضافه\u200cی امروز: +{b} ⭐', streakStart: 'هر روز پشت\u200cسرهم جایزه بگیر تا 🔥 زنجیره بسازی و ⭐ اضافه بگیری'});
Object.assign(window.I18N.ar, {notifLabel: 'تنبيهات البوت', streakLine: '🔥 سلسلة {n} أيام! مكافأة إضافية: +{b} ⭐', streakStart: 'استلم يومياً بشكل متتالٍ لبناء 🔥 سلسلة والحصول على ⭐ إضافية'});
Object.assign(window.I18N.ru, {notifLabel: 'Уведомления бота', streakLine: '🔥 Серия {n} дн.! Бонус: +{b} ⭐', streakStart: 'Забирайте награду каждый день подряд, чтобы набрать 🔥 серию и бонус ⭐'});
Object.assign(window.I18N.en, {adsgTitle: '📺 Watch an ad', adsgBtn: '▶ Watch ad', adsgLeft: 'Today: {n} of {d} left', adsgDone: '✅ No more ads today — come back tomorrow', adsgGot: 'You received {n}!', adsgFail: 'Ad was not completed or is unavailable. Try again later.', e_ADS_OFF: 'Ads are currently unavailable.', e_ADS_CAP: 'Daily ad limit reached.', e_ADS_COOLDOWN: 'Please wait before the next ad.', e_ADS_TOO_FAST: 'Please watch the ad to the end.', e_ADS_BAD_TOKEN: 'Ad was not completed or is unavailable. Try again later.'});
Object.assign(window.I18N.fa, {adsgTitle: '📺 تماشای تبلیغ', adsgBtn: '▶ تماشای تبلیغ', adsgLeft: 'امروز {n} از {d} باقی مانده', adsgDone: '✅ امروز تبلیغ دیگری نیست — فردا بیایید', adsgGot: '{n} دریافت کردید!', adsgFail: 'تبلیغ کامل نشد یا در دسترس نیست. بعداً دوباره امتحان کنید.', e_ADS_OFF: 'تبلیغات فعلاً در دسترس نیست.', e_ADS_CAP: 'سقف روزانه\u200cی تبلیغات پر شد.', e_ADS_COOLDOWN: 'تا تبلیغ بعدی کمی صبر کنید.', e_ADS_TOO_FAST: 'لطفاً تبلیغ را تا آخر ببینید.', e_ADS_BAD_TOKEN: 'تبلیغ کامل نشد یا در دسترس نیست. بعداً دوباره امتحان کنید.'});
Object.assign(window.I18N.ar, {adsgTitle: '📺 شاهد إعلاناً', adsgBtn: '▶ شاهد الإعلان', adsgLeft: 'اليوم: متبقي {n} من {d}', adsgDone: '✅ لا مزيد من الإعلانات اليوم — عد غداً', adsgGot: 'حصلت على {n}!', adsgFail: 'لم يكتمل الإعلان أو غير متاح. حاول لاحقاً.', e_ADS_OFF: 'الإعلانات غير متاحة حالياً.', e_ADS_CAP: 'تم الوصول إلى الحد اليومي للإعلانات.', e_ADS_COOLDOWN: 'انتظر قبل الإعلان التالي.', e_ADS_TOO_FAST: 'يرجى مشاهدة الإعلان حتى النهاية.', e_ADS_BAD_TOKEN: 'لم يكتمل الإعلان أو غير متاح. حاول لاحقاً.'});
Object.assign(window.I18N.ru, {adsgTitle: '📺 Смотреть рекламу', adsgBtn: '▶ Смотреть', adsgLeft: 'Сегодня осталось {n} из {d}', adsgDone: '✅ На сегодня реклама закончилась — приходите завтра', adsgGot: 'Вы получили {n}!', adsgFail: 'Реклама не досмотрена или недоступна. Попробуйте позже.', e_ADS_OFF: 'Реклама сейчас недоступна.', e_ADS_CAP: 'Дневной лимит рекламы исчерпан.', e_ADS_COOLDOWN: 'Подождите до следующей рекламы.', e_ADS_TOO_FAST: 'Досмотрите рекламу до конца.', e_ADS_BAD_TOKEN: 'Реклама не досмотрена или недоступна. Попробуйте позже.'});
Object.assign(window.I18N.en, {e_TASK_FULL: '❌ This channel order is complete.'});
Object.assign(window.I18N.fa, {e_TASK_FULL: '❌ سفارش این کانال تکمیل شده است.'});
Object.assign(window.I18N.ar, {e_TASK_FULL: '❌ اكتمل طلب هذه القناة.'});
Object.assign(window.I18N.ru, {e_TASK_FULL: '❌ Заказ на этот канал выполнен.'});
Object.assign(window.I18N.en, {orderBtn: '📣 Order advertising', orderContact: '📩 Contact us to order'});
Object.assign(window.I18N.fa, {orderBtn: '📣 سفارش تبلیغ', orderContact: '📩 ارتباط برای سفارش'});
Object.assign(window.I18N.ar, {orderBtn: '📣 اطلب إعلاناً', orderContact: '📩 تواصل معنا للطلب'});
Object.assign(window.I18N.ru, {orderBtn: '📣 Заказать рекламу', orderContact: '📩 Связаться для заказа'});
Object.assign(window.I18N.en, {"orderBannerSub": "Promote your channel or group", "orderUnitLine": "Price: {n} USDT per member", "orderKind": "What do you want to promote?", "orderKindChannel": "Channel", "orderKindGroup": "Group", "orderLink": "Channel / group username or link", "orderQty": "Number of members (min {min})", "orderNoteLbl": "Note (optional)", "orderNotePh": "Anything we should know…", "orderTotal": "Estimated total: {n} USDT", "orderSubmit": "📨 Submit order", "orderSent": "✅ Order sent! We will contact you on Telegram.", "orderMine": "Your orders", "orderSt_new": "🆕 New", "orderSt_contacted": "📩 Contacted", "orderSt_paid": "💰 Paid", "orderSt_running": "🚀 Running", "orderSt_done": "✅ Done", "orderSt_rejected": "❌ Rejected", "orderNote": "Payment is in USDT. After you submit, we contact you on Telegram to confirm the price and start your promotion.", "e_BAD_LINK": "❌ Enter a valid channel/group username or t.me link.", "e_BAD_QTY": "❌ Invalid number of members (check the minimum).", "e_BAD_KIND": "❌ Choose channel or group.", "e_TOO_MANY_ORDERS": "❌ You already have 5 open orders.", "e_ORDER_OFF": "❌ Ordering is not available now."});
Object.assign(window.I18N.fa, {"orderBannerSub": "کانال یا گروه خود را تبلیغ کنید", "orderUnitLine": "قیمت: {n} تتر (USDT) برای هر عضو", "orderKind": "چه چیزی را تبلیغ می‌کنید؟", "orderKindChannel": "کانال", "orderKindGroup": "گروه", "orderLink": "نام کاربری یا لینک کانال / گروه", "orderQty": "تعداد عضو (حداقل {min})", "orderNoteLbl": "توضیح (اختیاری)", "orderNotePh": "اگر نکته‌ای هست بنویسید…", "orderTotal": "مبلغ تقریبی: {n} تتر", "orderSubmit": "📨 ثبت سفارش", "orderSent": "✅ سفارش ثبت شد! در تلگرام با شما تماس می‌گیریم.", "orderMine": "سفارش‌های شما", "orderSt_new": "🆕 جدید", "orderSt_contacted": "📩 تماس گرفته شد", "orderSt_paid": "💰 پرداخت شد", "orderSt_running": "🚀 در حال اجرا", "orderSt_done": "✅ انجام شد", "orderSt_rejected": "❌ رد شد", "orderNote": "پرداخت به تتر (USDT) است. بعد از ثبت سفارش، در تلگرام با شما تماس می‌گیریم تا قیمت را تایید و تبلیغ را شروع کنیم.", "e_BAD_LINK": "❌ نام کاربری یا لینک t.me معتبر کانال/گروه را وارد کنید.", "e_BAD_QTY": "❌ تعداد عضو نامعتبر است (حداقل را بررسی کنید).", "e_BAD_KIND": "❌ کانال یا گروه را انتخاب کنید.", "e_TOO_MANY_ORDERS": "❌ شما ۵ سفارش باز دارید.", "e_ORDER_OFF": "❌ ثبت سفارش فعلاً در دسترس نیست."});
Object.assign(window.I18N.ar, {"orderBannerSub": "روّج لقناتك أو مجموعتك", "orderUnitLine": "السعر: {n} USDT لكل عضو", "orderKind": "ماذا تريد أن تروّج؟", "orderKindChannel": "قناة", "orderKindGroup": "مجموعة", "orderLink": "اسم المستخدم أو رابط القناة / المجموعة", "orderQty": "عدد الأعضاء (الحد الأدنى {min})", "orderNoteLbl": "ملاحظة (اختياري)", "orderNotePh": "أي شيء نحتاج معرفته…", "orderTotal": "الإجمالي التقريبي: {n} USDT", "orderSubmit": "📨 إرسال الطلب", "orderSent": "✅ تم إرسال الطلب! سنتواصل معك على تيليجرام.", "orderMine": "طلباتك", "orderSt_new": "🆕 جديد", "orderSt_contacted": "📩 تم التواصل", "orderSt_paid": "💰 مدفوع", "orderSt_running": "🚀 قيد التنفيذ", "orderSt_done": "✅ منجز", "orderSt_rejected": "❌ مرفوض", "orderNote": "الدفع بعملة USDT. بعد الإرسال سنتواصل معك على تيليجرام لتأكيد السعر وبدء الترويج.", "e_BAD_LINK": "❌ أدخل اسم مستخدم أو رابط t.me صالحاً.", "e_BAD_QTY": "❌ عدد غير صالح (تحقق من الحد الأدنى).", "e_BAD_KIND": "❌ اختر قناة أو مجموعة.", "e_TOO_MANY_ORDERS": "❌ لديك 5 طلبات مفتوحة.", "e_ORDER_OFF": "❌ الطلب غير متاح حالياً."});
Object.assign(window.I18N.ru, {"orderBannerSub": "Продвиньте свой канал или группу", "orderUnitLine": "Цена: {n} USDT за участника", "orderKind": "Что продвигаем?", "orderKindChannel": "Канал", "orderKindGroup": "Группа", "orderLink": "Username или ссылка на канал / группу", "orderQty": "Число участников (мин. {min})", "orderNoteLbl": "Комментарий (необязательно)", "orderNotePh": "Что нам нужно знать…", "orderTotal": "Примерная сумма: {n} USDT", "orderSubmit": "📨 Отправить заказ", "orderSent": "✅ Заказ отправлен! Мы свяжемся с вами в Telegram.", "orderMine": "Ваши заказы", "orderSt_new": "🆕 Новый", "orderSt_contacted": "📩 Связались", "orderSt_paid": "💰 Оплачен", "orderSt_running": "🚀 Выполняется", "orderSt_done": "✅ Готово", "orderSt_rejected": "❌ Отклонён", "orderNote": "Оплата в USDT. После отправки мы свяжемся с вами в Telegram, чтобы подтвердить цену и начать продвижение.", "e_BAD_LINK": "❌ Укажите корректный username или ссылку t.me.", "e_BAD_QTY": "❌ Неверное число участников (см. минимум).", "e_BAD_KIND": "❌ Выберите канал или группу.", "e_TOO_MANY_ORDERS": "❌ У вас уже 5 открытых заказов.", "e_ORDER_OFF": "❌ Заказ сейчас недоступен."});
Object.assign(window.I18N.en, {"guideStay": "🕒 Stay in the channel at least {t}.", "stayClaimed": "🕒 Stay at least {t} or the reward is taken back."});
Object.assign(window.I18N.fa, {"guideStay": "🕒 حداقل {t} در کانال بمانید.", "stayClaimed": "🕒 حداقل {t} بمانید؛ در غیر این صورت پاداش کسر می‌شود."});
Object.assign(window.I18N.ar, {"guideStay": "🕒 ابقَ في القناة {t} على الأقل.", "stayClaimed": "🕒 ابقَ {t} على الأقل وإلا تُسترد المكافأة."});
Object.assign(window.I18N.ru, {"guideStay": "🕒 Оставайтесь в канале не менее {t}.", "stayClaimed": "🕒 Оставайтесь не менее {t}, иначе награда будет списана."});

Object.assign(window.I18N.en, {"partnersTitle": "🤝 Partner apps"});
Object.assign(window.I18N.fa, {"partnersTitle": "🤝 اپ‌های همکار"});
Object.assign(window.I18N.ar, {"partnersTitle": "🤝 تطبيقات شريكة"});
Object.assign(window.I18N.ru, {"partnersTitle": "🤝 Приложения-партнёры"});

Object.assign(window.I18N.en, {"partnerClaim": "✅ Claim reward", "partnerGot": "🎉 Reward received"});
Object.assign(window.I18N.fa, {"partnerClaim": "✅ دریافت پاداش", "partnerGot": "🎉 پاداش دریافت شد"});
Object.assign(window.I18N.ar, {"partnerClaim": "✅ استلام المكافأة", "partnerGot": "🎉 تم استلام المكافأة"});
Object.assign(window.I18N.ru, {"partnerClaim": "✅ Получить награду", "partnerGot": "🎉 Награда получена"});

Object.assign(window.I18N.en, {"partnerHint": "⏱ Open the app, stay at least {n} s, then come back to claim.", "partnerNeed": "⏱ Please stay in the partner app at least {n} seconds, then come back."});
Object.assign(window.I18N.fa, {"partnerHint": "⏱ اپ را باز کنید، حداقل {n} ثانیه در آن بمانید و برگردید تا پاداش بگیرید.", "partnerNeed": "⏱ حداقل {n} ثانیه در اپ همکار بمانید و بعد برگردید."});
Object.assign(window.I18N.ar, {"partnerHint": "⏱ افتح التطبيق وابقَ {n} ثانية على الأقل ثم عد لاستلام المكافأة.", "partnerNeed": "⏱ ابقَ في التطبيق الشريك {n} ثانية على الأقل ثم عد."});
Object.assign(window.I18N.ru, {"partnerHint": "⏱ Откройте приложение, пробудьте там не менее {n} с и вернитесь за наградой.", "partnerNeed": "⏱ Пробудьте в приложении-партнёре не менее {n} с и вернитесь."});

Object.assign(window.I18N.en, {"tabPartners": "🤝 Apps"});
Object.assign(window.I18N.fa, {"tabPartners": "🤝 اپ‌ها"});
Object.assign(window.I18N.ar, {"tabPartners": "🤝 تطبيقات"});
Object.assign(window.I18N.ru, {"tabPartners": "🤝 Приложения"});

Object.assign(window.I18N.en, {"stayH": "{n} h", "stayD": "{n} days", "openChannel": "🔗 Open channel", "noNewTasks": "No new tasks right now — completed tasks are hidden. Check back soon!"});
Object.assign(window.I18N.fa, {"stayH": "{n} ساعت", "stayD": "{n} روز", "openChannel": "🔗 باز کردن کانال", "noNewTasks": "فعلاً تسک جدیدی نیست؛ تسک‌های انجام‌شده پنهان شده‌اند. بعداً سر بزنید!"});
Object.assign(window.I18N.ar, {"stayH": "{n} ساعة", "stayD": "{n} أيام", "openChannel": "🔗 فتح القناة", "noNewTasks": "لا توجد مهام جديدة الآن — المهام المنجزة مخفية. عد قريباً!"});
Object.assign(window.I18N.ru, {"stayH": "{n} ч.", "stayD": "{n} дн.", "openChannel": "🔗 Открыть канал", "noNewTasks": "Новых заданий пока нет — выполненные скрыты. Загляните позже!"});

Object.assign(window.I18N.en, {"chOrdersTitle": "📦 My channel orders", "chOrderProg": "{done} / {target} members", "chOrderDone": "✅ Completed", "chOrderRun": "🟡 In progress", "chOrderPaused": "⏸ Paused", "chStayFinal": "🏁 {t} retention completed", "chStayUntil": "🕒 Retention check ({t}) until {d}", "chStayOnly": "🕒 Only members who stay {t} are counted"});
Object.assign(window.I18N.fa, {"chOrdersTitle": "📦 سفارش‌های کانال من", "chOrderProg": "{done} / {target} عضو", "chOrderDone": "✅ کامل شد", "chOrderRun": "🟡 در حال انجام", "chOrderPaused": "⏸ متوقف", "chStayFinal": "🏁 ماندگاری {t} کامل شد", "chStayUntil": "🕒 بررسی ماندگاری ({t}) تا {d}", "chStayOnly": "🕒 فقط اعضای ماندگار ({t}) شمرده می‌شوند"});
Object.assign(window.I18N.ar, {"chOrdersTitle": "📦 طلبات قناتي", "chOrderProg": "{done} / {target} عضو", "chOrderDone": "✅ مكتمل", "chOrderRun": "🟡 قيد التنفيذ", "chOrderPaused": "⏸ متوقف", "chStayFinal": "🏁 اكتمل الاحتفاظ ({t})", "chStayUntil": "🕒 فحص الاحتفاظ ({t}) حتى {d}", "chStayOnly": "🕒 يُحتسب فقط الأعضاء الذين يبقون {t}"});
Object.assign(window.I18N.ru, {"chOrdersTitle": "📦 Мои заказы канала", "chOrderProg": "{done} / {target} участн.", "chOrderDone": "✅ Выполнен", "chOrderRun": "🟡 В процессе", "chOrderPaused": "⏸ Приостановлен", "chStayFinal": "🏁 Удержание ({t}) завершено", "chStayUntil": "🕒 Проверка удержания ({t}) до {d}", "chStayOnly": "🕒 Учитываются только оставшиеся {t}"});
Object.assign(window.I18N.en, {"orderContactLbl":"Your Telegram ID / contact (to follow up)","orderEdit":"✏️ Edit","orderCancel":"🚫 Cancel order","orderCancelAsk":"Cancel this order?","orderCancelEdit":"Stop editing","orderSave":"Save changes","orderSaved":"✅ Order updated","orderSt_awaiting":"⏳ Awaiting payment","orderSt_cancelled":"🚫 Cancelled","e_ORDER_LOCKED":"This order can no longer be changed — contact support.","e_PRIVATE_LINK":"Private invite links are not supported.","orderBack":"← Back"});
Object.assign(window.I18N.fa, {"orderContactLbl":"آیدی تلگرام / راه تماس شما (برای پیگیری)","orderEdit":"✏️ ویرایش","orderCancel":"🚫 لغو سفارش","orderCancelAsk":"این سفارش لغو شود؟","orderCancelEdit":"انصراف از ویرایش","orderSave":"ذخیره تغییرات","orderSaved":"✅ سفارش به‌روز شد","orderSt_awaiting":"⏳ در انتظار پرداخت","orderSt_cancelled":"🚫 لغو شد","e_ORDER_LOCKED":"این سفارش دیگر قابل تغییر نیست؛ با پشتیبانی تماس بگیرید.","e_PRIVATE_LINK":"لینک دعوت خصوصی پشتیبانی نمی‌شود.","orderBack":"→ بازگشت"});
Object.assign(window.I18N.ar, {"orderContactLbl":"معرّف تلغرام / وسيلة التواصل (للمتابعة)","orderEdit":"✏️ تعديل","orderCancel":"🚫 إلغاء الطلب","orderCancelAsk":"إلغاء هذا الطلب؟","orderCancelEdit":"إيقاف التعديل","orderSave":"حفظ التغييرات","orderSaved":"✅ تم تحديث الطلب","orderSt_awaiting":"⏳ بانتظار الدفع","orderSt_cancelled":"🚫 ملغى","e_ORDER_LOCKED":"لا يمكن تعديل هذا الطلب بعد الآن — تواصل مع الدعم.","e_PRIVATE_LINK":"روابط الدعوة الخاصة غير مدعومة.","orderBack":"→ رجوع"});
Object.assign(window.I18N.ru, {"orderContactLbl":"Ваш Telegram ID / контакт (для связи)","orderEdit":"✏️ Изменить","orderCancel":"🚫 Отменить заказ","orderCancelAsk":"Отменить этот заказ?","orderCancelEdit":"Отменить правку","orderSave":"Сохранить","orderSaved":"✅ Заказ обновлён","orderSt_awaiting":"⏳ Ожидает оплаты","orderSt_cancelled":"🚫 Отменён","e_ORDER_LOCKED":"Заказ больше нельзя изменить — обратитесь в поддержку.","e_PRIVATE_LINK":"Приватные ссылки не поддерживаются.","orderBack":"← Назад"});

Object.assign(window.I18N.en, {"stayD1":"1 day","stayH1":"1 hour","annClose":"Close","annOk":"OK"});
Object.assign(window.I18N.fa, {"stayD1":"۱ روز","stayH1":"۱ ساعت","annClose":"بستن","annOk":"باشه"});
Object.assign(window.I18N.ar, {"stayD1":"يوم واحد","stayH1":"ساعة واحدة","annClose":"إغلاق","annOk":"حسناً"});
Object.assign(window.I18N.ru, {"stayD1":"1 дн.","stayH1":"1 ч.","annClose":"Закрыть","annOk":"ОК"});
Object.assign(window.I18N.en, {gigaTitle: '🎬 Watch another ad'});
Object.assign(window.I18N.fa, {gigaTitle: '🎬 تماشای تبلیغ دیگر'});
Object.assign(window.I18N.ar, {gigaTitle: '🎬 شاهد إعلاناً آخر'});
Object.assign(window.I18N.ru, {gigaTitle: '🎬 Ещё одна реклама'});
