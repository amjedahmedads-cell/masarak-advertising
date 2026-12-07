# تشغيل بوت واتساب مسارك

هذا الدليل يشغّل الرد الآلي على رسائل العملاء الواردة. لا ترسل الخدمة رسائل تسويقية إلى أرقام جُمعت من الإنترنت.

## إذا كان وكيلك على ElevenLabs

الأسهل هو استخدام قناة واتساب الأصلية في ElevenLabs بدل هذا الجسر البرمجي:

1. افتح ElevenLabs ثم **Channels → WhatsApp → Import account**.
2. أكمل تفويض Meta واختر حساب WhatsApp Business ورقم الهاتف.
3. بعد استيراد الرقم، افتح تفاصيله وعيّن وكيل ElevenLabs، ثم فعّل استقبال الرسائل.
4. ضع تعليمات [AGENT_INSTRUCTIONS_AR.md](AGENT_INSTRUCTIONS_AR.md) في إعدادات الوكيل.

في هذا المسار لا تحتاج عادةً إلى إعداد Webhook يدوي في Meta أو إدخال WHATSAPP_VERIFY_TOKEN في ElevenLabs. رمز التحقق المحفوظ في ملف .env يخص الجسر المخصص فقط. لا تشغّل المسارين على الرقم نفسه. راجع [دليل ElevenLabs الرسمي](https://elevenlabs.io/docs/eleven-agents/whatsapp/getting-started). يشترط الاستيراد رقمًا غير مستخدم حاليًا في تطبيق WhatsApp Business أو لدى مزود آخر؛ وقد لا يمكن استيراد حساب WhatsApp Business منشأ تحت تطبيق مطور Meta.

استخدم بقية هذا الدليل فقط إذا كنت تريد تشغيل الجسر البرمجي المخصص بدل تكامل ElevenLabs الأصلي.

## 1. جهّز اتصال ElevenLabs

يستخدم الجسر واجهة ElevenLabs للمحادثات النصية. أدخل `ELEVENLABS_API_KEY` في إعدادات الأسرار في الاستضافة، واستخدم معرّف الوكيل `agent_7601m96n66gbfn9smfc1a34s2678`. يمكن تحديد `ELEVENLABS_AGENT_BRANCH_ID` إذا أردت استخدام فرع معين. لا ترسل مفتاح API في المحادثة ولا تضعه في ملفات الموقع. واجهتا إنشاء المحادثة وإرسال الرسائل موصوفتان حالياً بأنهما Alpha وقد تتغيران.

## 2. انشر خدمة الربط

انشر مجلد whatsapp-api في استضافة سحابية تدعم Docker وصِل له اسم نطاق أو عنوان HTTPS عام. يستخدم المجلد ملف Dockerfile الجاهز؛ لا تضع أسرار Meta في ملفات الموقع.

### إعداد Render الجاهز

أضفت ملف Blueprint باسم [render.yaml](../render.yaml). بعد رفع المشروع إلى مستودع GitHub:

1. من لوحة Render أنشئ Blueprint جديدًا واختر هذا المستودع.
2. سيقرأ Render ملف render.yaml وينشئ خدمة Docker باسم masarak-whatsapp-api.
3. عند طلب القيم السرية، أدخل قيم Meta والوكيل، واستخدم قيمة WHATSAPP_VERIFY_TOKEN المحفوظة في ملف .env المحلي.
4. بعد نجاح النشر، انسخ عنوان onrender.com للخدمة واستخدمه بدل اسم-خدمتك في هذا الدليل.

تعريف Blueprint يستخدم sync: false لإدخال الأسرار في لوحة Render بدل تخزينها في ملف الإعداد. راجع [مرجع Render Blueprint](https://render.com/docs/blueprint-spec).

أضف القيم التالية في قسم Environment Variables أو Secrets في الاستضافة:

| المتغير | القيمة |
| --- | --- |
| WHATSAPP_VERIFY_TOKEN | قيمة عشوائية محفوظة في ملف .env المحلي؛ استخدم القيمة نفسها في Meta. |
| WHATSAPP_ACCESS_TOKEN | رمز الوصول الذي يصدره إعداد WhatsApp في Meta. |
| WHATSAPP_PHONE_NUMBER_ID | معرّف رقم الهاتف من إعداد WhatsApp في Meta، وليس رقم الهاتف بصيغته المعتادة. |
| META_APP_SECRET | App Secret من تطبيق Meta، للتحقق من توقيع Webhook. |
| ELEVENLABS_API_KEY | مفتاح API سري من ElevenLabs. أدخله في إعدادات الاستضافة فقط. |
| ELEVENLABS_AGENT_ID | `agent_7601m96n66gbfn9smfc1a34s2678` |
| ELEVENLABS_AGENT_BRANCH_ID | `agtbrch_9401m96n66gceqa88fs6b2ex54k6` للفرع الحالي؛ اتركه فارغاً إذا لم تستخدم فرعاً محدداً. |
| META_GRAPH_API_VERSION | إصدار Graph API المدعوم في تطبيقك. القيمة الافتراضية في الخدمة v27.0. |

بعد النشر، تحقق من أن `https://اسم-خدمتك/health` يعرض `{"ok":true}`. رابط Meta الذي ستستخدمه هو `https://اسم-خدمتك/webhook`.

## 3. اربط الخدمة في Meta

1. افتح تطبيقك في [Meta for Developers](https://developers.facebook.com/) وسجّل الدخول إلى الحساب الذي يملك إعدادات WhatsApp Business.
2. افتح إعداد WhatsApp ثم قسم Configuration أو Webhooks.
3. أدخل Callback URL: https://اسم-خدمتك/webhook.
4. أدخل Verify Token الموجود في ملف .env المحلي، ثم اضغط Verify and Save.
5. اشترك في حقل messages.
6. تأكد أن تطبيق Meta مرتبط بحساب WhatsApp Business ورقم الهاتف الصحيح.

تتحقق Meta من العنوان بإرسال طلب HTTPS، ويتعين على الخادم إعادة قيمة hub.challenge بعد مطابقة Verify Token. بعد ذلك يرسل Meta إشعارات الرسائل الواردة إلى العنوان. راجع [دليل إعداد Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) و[Webhooks لواتساب](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-whatsapp/).

## 4. جرّب الرد الآلي

أرسل رسالة من هاتفك إلى رقم WhatsApp Business المتصل. يجب أن تصل الرسالة إلى Webhook الوكيل، ويرجع الوكيل reply، ثم ترسل الخدمة الرد للعميل. راجع سجلات الاستضافة إذا لم يصل الرد.

لا تضع Access Token أو App Secret أو ElevenLabs API Key في GitHub أو الموقع أو المحادثة. أدخلها فقط في صفحة الأسرار الخاصة بالاستضافة. لا يمكن إكمال التفعيل حتى تكون بيانات Meta وElevenLabs متاحة في إعدادات الخدمة.
