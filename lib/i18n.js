const MESSAGES = {
  'app.title': ['बोल खाता', 'Bol Khata'],
  'app.tagline': ['आवाज़ से चलने वाली हिंग्लिश उधार खाता ऐप', 'Voice-first Hinglish udhaar ledger'],
  'app.brandSub': ['बोल खाता · आपका आवाज़ी खाता', 'Bol Khata · Your voice ledger'],
  'app.loading': ['लोड हो रहा है…', 'Loading…'],

  'nav.ledger': ['खाता', 'Ledger'],
  'nav.reports': ['रिपोर्ट', 'Reports'],
  'nav.type': ['लिखें', 'Type'],
  'nav.settings': ['सेटिंग्स', 'Settings'],
  'nav.mic': ['बोलिए', 'Speak'],
  'nav.home': ['होम', 'Home'],

  'empty.customers.title': ['अभी कोई ग्राहक नहीं', 'No customers yet'],
  'empty.customers.body': ['जैसे ही आप बोलकर या लिखकर उधार लिखेंगे, ग्राहक यहाँ दिखेंगे।', 'Your customers will appear here once you add an udhaar by voice or typing.'],
  'empty.customers.example': ['“रामू को 500 रुपये उधार लिखो”', 'Try: “Ramu ko 500 udhaar likho”'],
  'empty.reports.title': ['रिपोर्ट जल्द आ रही है', 'Reports coming soon'],
  'empty.reports.body': ['दिन, हफ़्ते और महीने का उधार-जमा हिसाब एक नज़र में देखें।', 'See daily, weekly and monthly credit and payments at a glance.'],
  'empty.settings.title': ['सेटिंग्स जल्द आ रही हैं', 'Settings coming soon'],
  'empty.settings.body': ['थीम, आवाज़, भाषा और बैकअप विकल्प यहाँ मिलेंगे।', 'Theme, voice, language and backup options live here.'],
  'empty.customer.title': ['अभी कोई एंट्री नहीं', 'No entries yet'],
  'empty.customer.body': ['इस ग्राहक की पहली उधार या जमा एंट्री जोड़ें।', 'Add this customer’s first credit or payment entry.'],

  'customers.title': ['ग्राहक', 'Customers'],
  'customers.label': ['ग्राहक', 'Customer'],
  'customers.search': ['ग्राहक खोजें', 'Search customers'],
  'customers.searchPlaceholder': ['ग्राहक खोजें / Search customers', 'Search customers / ग्राहक खोजें'],
  'customers.noResults': ['कोई ग्राहक नहीं मिला', 'No matching customer'],
  'customers.noResultsBody': ['नाम या उपनाम बदलकर फिर खोजें।', 'Try a different name or alias.'],
  'customers.name': ['नाम', 'Name'],
  'customers.aliases': ['उपनाम', 'Aliases'],
  'customers.aliasesHint': ['कॉमा से अलग करें', 'Separate with commas'],
  'customers.note': ['नोट', 'Note'],
  'customers.phone': ['फ़ोन नंबर', 'Phone number'],
  'customers.phonePlaceholder': ['जैसे 98765 43210', 'e.g. 98765 43210'],
  'customers.count': ['ग्राहक', 'customers'],
  'customers.owe': ['से लेना है', 'owe you'],
  'customers.allClear': ['किसी से कुछ लेना बाकी नहीं', 'Nothing pending from anyone'],
  'customers.add': ['नया ग्राहक', 'New customer'],
  'customers.edit': ['ग्राहक संपादित करें', 'Edit customer'],
  'customers.details': ['ग्राहक विवरण', 'Customer details'],
  'customers.saveFailed': ['ग्राहक सेव नहीं हो सका', 'Could not save customer'],

  'ledger.title': ['खाता', 'Ledger'],
  'ledger.totalDue': ['कुल बाकी उधार', 'Total to collect'],
  'ledger.totalAdvance': ['कुल अग्रिम', 'Total advance'],
  'ledger.todayCredit': ['आज उधार', 'Credit today'],
  'ledger.todayPayment': ['आज जमा', 'Received today'],
  'ledger.credit': ['उधार', 'Credit'],
  'ledger.payment': ['जमा', 'Payment'],
  'ledger.creditShort': ['उधार', 'Udhaar'],
  'ledger.paymentShort': ['जमा', 'Jamaa'],
  'ledger.due': ['बाकी', 'Due'],
  'ledger.advance': ['अग्रिम', 'Advance'],
  'ledger.balance': ['बैलेंस', 'Balance'],
  'ledger.entries': ['एंट्रियाँ', 'Entries'],
  'ledger.noEntries': ['अभी कोई एंट्री नहीं', 'No entries yet'],
  'ledger.lastActivity': ['आख़िरी गतिविधि', 'Last activity'],
  'ledger.date': ['तारीख़', 'Date'],
  'ledger.time': ['समय', 'Time'],
  'ledger.amount': ['रकम', 'Amount'],
  'ledger.items': ['सामान', 'Items'],
  'ledger.note': ['नोट', 'Note'],
  'ledger.source': ['स्रोत', 'Source'],
  'ledger.undoLast': ['आख़िरी एंट्री हटाएँ', 'Undo last entry'],
  'ledger.undoDone': ['आख़िरी एंट्री हटा दी गई', 'Last entry removed'],
  'ledger.nothingToUndo': ['हटाने के लिए कोई एंट्री नहीं', 'Nothing to undo'],
  'ledger.balanceClear': ['हिसाब बराबर', 'All settled'],
  'ledger.addEntry': ['एंट्री जोड़ें', 'Add entry'],
  'ledger.entrySaved': ['एंट्री सेव हो गई', 'Entry saved'],
  'ledger.typePrompt': ['नाम और रकम लिखें', 'Type a name and amount'],
  'ledger.examplePlaceholder': ['जैसे: रामू को 500 उधार', 'e.g. Ramu ko 500 udhaar'],

  'txn.source.typed': ['लिखकर', 'Typed'],
  'txn.source.voice': ['बोलकर', 'Voice'],
  'txn.source.paper': ['कागज़ से', 'Paper scan'],
  'txn.source.import': ['आयात', 'Imported'],
  'txn.creditTo': ['उधार दिया', 'Credit given'],
  'txn.paymentFrom': ['जमा मिला', 'Payment received'],

  'buttons.save': ['सेव करें', 'Save'],
  'buttons.create': ['बनाएँ', 'Create'],
  'buttons.close': ['बंद करें', 'Close'],
  'buttons.undo': ['वापस लें', 'Undo'],
  'buttons.listen': ['सुनें', 'Listen'],
  'buttons.edit': ['संपादित करें', 'Edit'],
  'buttons.share': ['शेयर करें', 'Share'],
  'buttons.call': ['कॉल करें', 'Call'],
  'buttons.delete': ['हटाएँ', 'Delete'],
  'buttons.cancel': ['रद्द करें', 'Cancel'],
  'buttons.confirm': ['पक्का करें', 'Confirm'],
  'buttons.retry': ['फिर कोशिश करें', 'Retry'],
  'buttons.settings': ['सेटिंग्स', 'Settings'],
  'buttons.back': ['वापस', 'Back'],
  'buttons.add': ['जोड़ें', 'Add'],
  'buttons.done': ['हो गया', 'Done'],
  'buttons.ok': ['ठीक है', 'OK'],
  'buttons.send': ['भेजें', 'Send'],
  'buttons.search': ['खोजें', 'Search'],
  'buttons.clear': ['साफ़ करें', 'Clear'],
  'buttons.import': ['आयात करें', 'Import'],
  'buttons.export': ['निर्यात करें', 'Export'],
  'buttons.copy': ['कॉपी करें', 'Copy'],
  'buttons.print': ['प्रिंट करें', 'Print'],
  'buttons.download': ['डाउनलोड करें', 'Download'],
  'buttons.continue': ['आगे बढ़ें', 'Continue'],
  'buttons.skip': ['छोड़ें', 'Skip'],
  'buttons.allow': ['अनुमति दें', 'Allow'],

  'sheets.status.title': ['ऐप स्थिति', 'App status'],
  'sheets.status.subtitle': ['ऐप इस समय कैसे चल रहा है', 'How the app is running'],
  'sheets.status.allReady': ['सब कुछ तैयार है', 'All set'],
  'sheets.status.onDevice': ['इसी फ़ोन में', 'On-device'],
  'sheets.status.noAccount': ['अभी कोई इंटरनेट कनेक्शन या खाता ज़रूरी नहीं है।', 'No internet connection or account needed right now.'],
  'sheets.addCustomer.title': ['नया ग्राहक जोड़ें', 'Add customer'],
  'sheets.editCustomer.title': ['ग्राहक बदलें', 'Edit customer'],
  'sheets.confirmDelete.title': ['पक्का हटाएँ?', 'Delete for sure?'],
  'sheets.confirmDelete.body': ['यह एंट्री हमेशा के लिए हट जाएगी।', 'This entry will be removed permanently.'],
  'sheets.confirmUndo.title': ['आख़िरी एंट्री हटाएँ?', 'Undo last entry?'],
  'sheets.confirmUndo.body': ['सबसे नई एंट्री हट जाएगी।', 'The newest entry will be removed.'],

  'reports.title': ['रिपोर्ट', 'Reports'],
  'reports.subtitle': ['अपने धंधे का पूरा हिसाब', 'Your complete business summary'],
  'reports.period.today': ['आज', 'Today'],
  'reports.period.7d': ['7 दिन', '7 days'],
  'reports.period.month': ['इस महीने', 'This month'],
  'reports.period.all': ['सब', 'All'],
  'reports.periodLabel': ['अवधि', 'Period'],
  'reports.sendReport': ['रिपोर्ट भेजें', 'Send report'],
  'reports.duesList': ['बकाया सूची', 'Dues list'],
  'reports.entries': ['एंट्रियाँ', 'Entries'],
  'reports.sort': ['क्रम', 'Sort'],
  'reports.sort.newest': ['नई पहले', 'Newest first'],
  'reports.sort.oldest': ['पुरानी पहले', 'Oldest first'],
  'reports.sort.largest': ['बड़ी रकम पहले', 'Largest first'],
  'reports.totalCredit': ['कुल उधार', 'Total credit'],
  'reports.totalPayment': ['कुल जमा', 'Total payments'],
  'reports.net': ['अंतर', 'Net'],
  'reports.count': ['कुल एंट्रियाँ', 'Total entries'],
  'reports.noEntries': ['इस अवधि में कोई एंट्री नहीं', 'No entries in this period'],
  'reports.topDues': ['सबसे ज़्यादा बकाया', 'Top dues'],
  'reports.noDues': ['कोई बकाया नहीं', 'No dues pending'],
  'reports.summary': ['सारांश', 'Summary'],
  'reports.generatedOn': ['बनी तारीख़', 'Generated on'],
  'reports.statement': ['खाता विवरण', 'Statement'],
  'reports.closingBalance': ['अंतिम बैलेंस', 'Closing balance'],
  'reports.sendWhatsApp': ['WhatsApp पर भेजें', 'Send on WhatsApp'],
  'reports.sendTelegram': ['Telegram पर भेजें', 'Send on Telegram'],
  'reports.shareFailed': ['शेयर नहीं हो सका', 'Could not share'],

  'settings.title': ['सेटिंग्स', 'Settings'],
  'settings.subtitle': ['ऐप अपने हिसाब से', 'Make the app yours'],
  'settings.pages.voiceAi': ['आवाज़ और AI', 'Voice & AI'],
  'settings.pages.behavior': ['व्यवहार और ऑटोमेशन', 'Behavior & automation'],
  'settings.pages.reportsBank': ['रिपोर्ट और बैंक', 'Reports & bank'],
  'settings.pages.appearance': ['दिखावट', 'Appearance'],
  'settings.pages.language': ['भाषा', 'Language'],
  'settings.pages.loginSecurity': ['लॉगिन और सुरक्षा', 'Login & security'],
  'settings.pages.backup': ['बैकअप', 'Backup'],
  'settings.pages.privacy': ['प्राइवेसी', 'Privacy'],
  'settings.voiceAi.title': ['आवाज़ और AI', 'Voice & AI'],
  'settings.voiceAi.body': ['भाषा, आवाज़ और अपनी AI कुंजी चुनें।', 'Choose language, voice and your own AI key.'],
  'settings.behavior.title': ['व्यवहार और ऑटोमेशन', 'Behavior & automation'],
  'settings.behavior.body': ['ऑटो-रिमाइंडर और डिफ़ॉल्ट विकल्प सेट करें।', 'Set auto reminders and default behaviour.'],
  'settings.reportsBank.title': ['रिपोर्ट और बैंक', 'Reports & bank'],
  'settings.reportsBank.body': ['रिपोर्ट फ़ॉर्मेट और बैंक स्टेटमेंट विकल्प।', 'Report format and bank statement options.'],
  'settings.appearance.title': ['दिखावट', 'Appearance'],
  'settings.appearance.body': ['लाइट, डार्क या सिस्टम थीम चुनें।', 'Choose light, dark or system theme.'],
  'settings.language.title': ['भाषा', 'Language'],
  'settings.language.body': ['ऐप की भाषा बदलें।', 'Change the app language.'],
  'settings.loginSecurity.title': ['लॉगिन और सुरक्षा', 'Login & security'],
  'settings.loginSecurity.body': ['ऐप लॉक, PIN और पासवर्ड सेट करें।', 'Set app lock, PIN and password.'],
  'settings.backup.title': ['बैकअप', 'Backup'],
  'settings.backup.body': ['अपना खाता फ़ाइल में सुरक्षित रखें या वापस लाएँ।', 'Save your ledger to a file or restore it.'],
  'settings.privacy.title': ['प्राइवेसी', 'Privacy'],
  'settings.privacy.body': ['आपका डेटा इसी फ़ोन में रहता है।', 'Your data stays on this phone.'],
  'settings.language.hindi': ['हिंदी', 'Hindi'],
  'settings.language.english': ['अंग्रेज़ी', 'English'],
  'settings.language.hinglish': ['हिंग्लिश', 'Hinglish'],
  'settings.theme.auto': ['सिस्टम के हिसाब से', 'System default'],
  'settings.theme.light': ['लाइट', 'Light'],
  'settings.theme.dark': ['डार्क', 'Dark'],
  'settings.voiceLanguage': ['आवाज़ की भाषा', 'Voice language'],
  'settings.autoReminder': ['ऑटो रिमाइंडर', 'Auto reminder'],
  'settings.openReport': ['रिपोर्ट खोलें', 'Open report'],
  'settings.provider': ['AI प्रोवाइडर', 'AI provider'],
  'settings.apiKey': ['API कुंजी', 'API key'],
  'settings.apiKeyPlaceholder': ['अपनी कुंजी यहाँ डालें', 'Paste your key here'],
  'settings.apiKeySaved': ['कुंजी इसी फ़ोन में सेव रहेगी', 'Key is stored only on this phone'],
  'settings.model': ['मॉडल', 'Model'],
  'settings.saved': ['सेव हो गया', 'Saved'],

  'providers.openai': ['OpenAI / कॉम्पैटिबल', 'OpenAI / Compatible'],
  'providers.gemini': ['Google Gemini', 'Google Gemini'],
  'providers.custom': ['कस्टम सर्वर', 'Custom server'],
  'providers.demo': ['डेमो', 'Demo'],
  'providers.none': ['कोई नहीं', 'None'],
  'providers.help': ['अपनी कुंजी सिर्फ़ इसी फ़ोन में रखी जाती है।', 'Your key is kept only on this phone.'],
  'providers.openaiHelp': ['OpenAI या किसी कॉम्पैटिबल API की कुंजी डालें।', 'Enter an OpenAI or compatible API key.'],
  'providers.geminiHelp': ['Google AI Studio से मुफ़्त कुंजी बनाएँ।', 'Create a free key in Google AI Studio.'],
  'providers.customHelp': ['अपने सर्वर का URL और कुंजी डालें।', 'Enter your server URL and key.'],
  'providers.demoHelp': ['बिना कुंजी आज़माने के लिए डेमो मोड।', 'Demo mode for trying without a key.'],
  'providers.baseUrl': ['सर्वर URL', 'Server URL'],

  'errors.micNotAllowed': ['माइक की अनुमति नहीं मिली। ब्राउज़र सेटिंग्स में अनुमति दें।', 'Microphone permission was denied. Allow it in browser settings.'],
  'errors.noSpeech': ['कुछ सुनाई नहीं दिया। फिर से बोलिए।', 'Didn’t catch any speech. Please try again.'],
  'errors.micFailed': ['आवाज़ सुनने में दिक्कत हुई।', 'Voice input failed.'],
  'errors.micUnsupported': ['यह ब्राउज़र आवाज़ सुनना सपोर्ट नहीं करता।', 'This browser does not support voice input.'],
  'errors.storage': ['डेटा सेव या लोड नहीं हो सका।', 'Could not save or load data.'],
  'errors.provider': ['AI प्रोवाइडर से जवाब नहीं मिला।', 'The AI provider did not respond.'],
  'errors.noKey': ['पहले अपनी API कुंजी सेटिंग्स में डालें।', 'Add your API key in settings first.'],
  'errors.quota': ['कोटा खत्म हो गया है। थोड़ी देर बाद कोशिश करें।', 'Quota exceeded. Try again later.'],
  'errors.timeout': ['समय खत्म हो गया। फिर कोशिश करें।', 'Request timed out. Please retry.'],
  'errors.invalidAmount': ['रकम सही और शून्य से ज़्यादा होनी चाहिए।', 'Amount must be a valid positive number.'],
  'errors.customerName': ['ग्राहक का नाम खाली नहीं हो सकता।', 'Customer name cannot be empty.'],
  'errors.importInvalid': ['यह बैकअप फ़ाइल सही नहीं है।', 'This backup file is not valid.'],
  'errors.network': ['इंटरनेट कनेक्शन नहीं है।', 'No internet connection.'],
  'errors.notFound': ['यह चीज़ नहीं मिली।', 'Not found.'],
  'errors.unknown': ['कुछ गलत हो गया। फिर कोशिश करें।', 'Something went wrong. Please retry.'],

  'bank.title': ['बैंक / UPI स्टेटमेंट', 'Bank / UPI statement'],
  'bank.subtitle': ['स्टेटमेंट फ़ाइल से लेन-देन पढ़ें।', 'Read transactions from a statement file.'],
  'bank.accountHolder': ['खाताधारक', 'Account holder'],
  'bank.accountNumber': ['खाता नंबर', 'Account number'],
  'bank.ifsc': ['IFSC', 'IFSC'],
  'bank.upi': ['UPI ID', 'UPI ID'],
  'bank.amount': ['रकम', 'Amount'],
  'bank.date': ['तारीख़', 'Date'],
  'bank.mode': ['माध्यम', 'Mode'],
  'bank.credit': ['जमा / क्रेडिट', 'Credit'],
  'bank.debit': ['नामे / डेबिट', 'Debit'],
  'bank.balance': ['बैलेंस', 'Balance'],
  'bank.statement': ['स्टेटमेंट', 'Statement'],
  'bank.selectFile': ['फ़ाइल चुनें', 'Choose file'],
  'bank.parsing': ['फ़ाइल पढ़ी जा रही है…', 'Reading file…'],
  'bank.noEntries': ['फ़ाइल में कोई लेन-देन नहीं मिला।', 'No transactions found in the file.'],
  'bank.summary': ['स्टेटमेंट सारांश', 'Statement summary'],
  'bank.importCredit': ['बैंक लेन-देन को उधार/जमा से जोड़ें', 'Match bank transactions to ledger'],
  'bank.unsupported': ['यह फ़ाइल फ़ॉर्मेट अभी सपोर्ट नहीं है।', 'This file format is not supported yet.'],

  'scan.title': ['कागज़ से स्कैन करें', 'Scan from paper'],
  'scan.subtitle': ['खाते की फ़ोटो लें और एंट्रियाँ अपने आप भरें।', 'Take a photo of your khata and fill entries automatically.'],
  'scan.takePhoto': ['फ़ोटो लें', 'Take photo'],
  'scan.choosePhoto': ['गैलरी से चुनें', 'Choose from gallery'],
  'scan.reading': ['फ़ोटो पढ़ी जा रही है…', 'Reading photo…'],
  'scan.detected': ['मिली एंट्रियाँ', 'Entries found'],
  'scan.noEntries': ['फ़ोटो में कोई एंट्री नहीं मिली।', 'No entries found in the photo.'],
  'scan.retry': ['दूसरी फ़ोटो लें', 'Take another photo'],
  'scan.confirm': ['एंट्रियाँ जोड़ें', 'Add entries'],
  'scan.photoHint': ['अच्छी रोशनी में साफ़ फ़ोटो लें।', 'Use good light and keep the page flat.'],
  'scan.cameraFailed': ['कैमरा नहीं खुल सका।', 'Could not open the camera.'],
  'scan.added': ['{count} एंट्रियाँ जोड़ी गईं', '{count} entries added'],
  'scan.newCustomers': ['{count} नए ग्राहक बने', '{count} new customers created'],

  'auth.title': ['ऐप लॉक', 'App lock'],
  'auth.subtitle': ['अपना खाता सुरक्षित रखें।', 'Keep your ledger private.'],
  'auth.createPin': ['4 अंकों का PIN बनाएँ', 'Create a 4-digit PIN'],
  'auth.confirmPin': ['PIN दोबारा डालें', 'Confirm your PIN'],
  'auth.enterPin': ['PIN डालें', 'Enter PIN'],
  'auth.unlock': ['खोलें', 'Unlock'],
  'auth.wrongPin': ['गलत PIN। फिर कोशिश करें।', 'Wrong PIN. Try again.'],
  'auth.pinMismatch': ['दोनों PIN अलग हैं।', 'PINs do not match.'],
  'auth.locked': ['बहुत बार गलत कोशिशें। थोड़ी देर बाद कोशिश करें।', 'Too many wrong attempts. Try again later.'],
  'auth.password': ['पासवर्ड', 'Password'],
  'auth.passwordPlaceholder': ['पासवर्ड डालें', 'Enter password'],
  'auth.showPassword': ['पासवर्ड दिखाएँ', 'Show password'],
  'auth.hidePassword': ['पासवर्ड छिपाएँ', 'Hide password'],
  'auth.login': ['लॉगिन', 'Login'],
  'auth.loginTitle': ['लॉगिन करें', 'Sign in'],
  'auth.loginSubtitle': ['अपना पासवर्ड डालकर खाता खोलें।', 'Enter your password to open your ledger.'],
  'auth.security': ['सुरक्षा', 'Security'],
  'auth.changePin': ['PIN बदलें', 'Change PIN'],
  'auth.enableLock': ['ऐप लॉक चालू करें', 'Enable app lock'],
  'auth.disableLock': ['ऐप लॉक बंद करें', 'Disable app lock'],
  'auth.logout': ['लॉगआउट', 'Log out'],
  'auth.setPassword': ['पासवर्ड सेट करें', 'Set password'],
  'auth.forgotPassword': ['पासवर्ड भूल गए?', 'Forgot password?'],

  'backup.export': ['बैकअप डाउनलोड करें', 'Download backup'],
  'backup.import': ['बैकअप वापस लाएँ', 'Restore backup'],
  'backup.importConfirm': ['मौजूदा डेटा बदल जाएगा। जारी रखें?', 'Existing data will be replaced. Continue?'],
  'backup.done': ['बैकअप तैयार है', 'Backup ready'],
  'backup.imported': ['{customers} ग्राहक और {txns} एंट्रियाँ वापस आईं', 'Restored {customers} customers and {txns} entries'],
  'backup.lastExport': ['आख़िरी बैकअप', 'Last backup'],
  'backup.fileHint': ['JSON बैकअप फ़ाइल चुनें', 'Choose a JSON backup file'],

  'privacy.onDevice': ['आपका डेटा इसी फ़ोन में रहता है।', 'Your data stays on this phone.'],
  'privacy.noServer': ['कोई सर्वर नहीं, कोई ट्रैकिंग नहीं।', 'No server, no tracking.'],
  'privacy.aiNote': ['AI सुविधाएँ सिर्फ़ तब काम करती हैं जब आप खुद कुंजी डालें।', 'AI features work only when you add your own key.'],
  'privacy.clearData': ['सारा डेटा हटाएँ', 'Clear all data'],
  'privacy.clearConfirm': ['सभी ग्राहक और एंट्रियाँ हमेशा के लिए हट जाएँगी।', 'All customers and entries will be deleted permanently.'],

  'language.hindi': ['हिंदी', 'Hindi'],
  'language.english': ['English', 'English'],
  'language.label': ['भाषा', 'Language'],
  'language.hint': ['हिंदी पहले, अंग्रेज़ी दूसरे में', 'Hindi first, English second'],
  'theme.auto': ['सिस्टम', 'System'],
  'theme.light': ['लाइट', 'Light'],
  'theme.dark': ['डार्क', 'Dark'],

  'status.ready': ['तैयार', 'Ready'],
  'status.offline': ['ऑफ़लाइन', 'Offline'],
  'status.online': ['ऑनलाइन', 'Online'],
  'status.voice': ['आवाज़', 'Voice'],
  'status.ai': ['AI', 'AI'],
  'status.mode': ['मोड', 'Mode'],
  'status.data': ['डेटा', 'Data'],

  'reminder.greetingHi': ['नमस्ते {name} जी,', 'Hello {name},'],
  'reminder.dueHi': ['आपका बकाया {amount} है। कृपया जल्द ही भुगतान कर दें।', 'Your pending balance is {amount}. Kindly clear it soon.'],
  'reminder.thanksHi': ['धन्यवाद — बोल खाता', 'Thank you — Bol Khata'],
  'reminder.advanceHi': ['आपका {amount} अग्रिम जमा है।', 'You have an advance of {amount}.'],
  'reminder.clearHi': ['आपका हिसाब बराबर है। धन्यवाद!', 'Your account is all settled. Thank you!'],

  'common.yes': ['हाँ', 'Yes'],
  'common.no': ['नहीं', 'No'],
  'common.all': ['सब', 'All'],
  'common.today': ['आज', 'Today'],
  'common.yesterday': ['कल', 'Yesterday'],
  'common.total': ['कुल', 'Total'],
  'common.close': ['बंद करें', 'Close'],
  'common.more': ['और', 'More'],
  'common.showMore': ['और दिखाएँ', 'Show more'],
  'common.cancel': ['रद्द', 'Cancel'],
  'common.confirm': ['पक्का', 'Confirm'],
  'common.delete': ['हटाएँ', 'Delete'],
  'common.edit': ['बदलें', 'Edit'],
  'common.none': ['कोई नहीं', 'None'],
  'common.unknown': ['अज्ञात', 'Unknown']
};

function build(index) {
  const out = {};
  for (const [key, pair] of Object.entries(MESSAGES)) {
    out[key] = pair[index];
  }
  return out;
}

export const dictionaries = {
  hi: Object.freeze(build(0)),
  en: Object.freeze(build(1))
};

export const LANGS = Object.freeze(['hi', 'en']);
export const DEFAULT_LANG = 'hi';

let currentLang = DEFAULT_LANG;

function validLang(lang) {
  return LANGS.includes(lang) ? lang : DEFAULT_LANG;
}

export function setLang(lang) {
  currentLang = validLang(lang);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = currentLang;
  }
  return currentLang;
}

export function getLang() {
  return currentLang;
}

export function has(key) {
  return Object.prototype.hasOwnProperty.call(dictionaries.hi, key)
    && Object.prototype.hasOwnProperty.call(dictionaries.en, key);
}

export function t(key, lang) {
  const resolved = validLang(lang ?? currentLang);
  const table = dictionaries[resolved];
  if (Object.prototype.hasOwnProperty.call(table, key)) return table[key];
  if (Object.prototype.hasOwnProperty.call(dictionaries.hi, key)) return dictionaries.hi[key];
  return String(key);
}

export function tf(key, vars = {}, lang) {
  if (typeof vars === 'string') {
    lang = vars;
    vars = {};
  }
  const template = t(key, lang);
  const values = vars && typeof vars === 'object' ? vars : {};
  return template.replace(/\{(\w+)\}/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(values, name) && values[name] !== undefined && values[name] !== null) {
      return String(values[name]);
    }
    return match;
  });
}
