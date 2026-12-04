export const LANGUAGE_OPTIONS = [
  ['zh-TW', '繁體中文'],
  ['en', 'English'],
  ['de', 'Deutsch'],
  ['ja', '日本語'],
  ['ko', '한국어'],
  ['fr', 'Français'],
  ['id', 'Bahasa Indonesia'],
];

export const LANGUAGE_TAGS = Object.fromEntries(LANGUAGE_OPTIONS);

const phrases = {
  '外觀與語言': ['Appearance & language', 'Darstellung & Sprache', '外観と言語', '화면 및 언어', 'Apparence et langue', 'Tampilan & bahasa'],
  '介面語言': ['Interface language', 'Anzeigesprache', '表示言語', '인터페이스 언어', 'Langue de l’interface', 'Bahasa antarmuka'],
  '深色模式': ['Dark mode', 'Dunkler Modus', 'ダークモード', '다크 모드', 'Mode sombre', 'Mode gelap'],
  '使用深色配色，降低夜間使用時的亮度。': ['Use a darker palette for comfortable viewing at night.', 'Verwenden Sie nachts ein dunkles Farbschema.', '夜間に見やすいダーク配色を使います。', '야간에 편안한 어두운 색상 테마를 사용합니다.', 'Utilisez une palette sombre pour le confort nocturne.', 'Gunakan warna gelap agar nyaman di malam hari.'],
  '偏好只保存在這個瀏覽器。': ['Preferences are saved in this browser.', 'Einstellungen werden in diesem Browser gespeichert.', '設定はこのブラウザーに保存されます。', '환경설정은 이 브라우저에 저장됩니다.', 'Les préférences sont enregistrées dans ce navigateur.', 'Preferensi disimpan di browser ini.'],
  '今日儀表板': ['Dashboard', 'Dashboard', '今日のダッシュボード', '오늘 대시보드', 'Tableau de bord', 'Dasbor'],
  '技能樹': ['Skill tree', 'Kompetenzbaum', 'スキルツリー', '스킬 트리', 'Arbre de compétences', 'Pohon keterampilan'],
  '類比卡庫': ['Analogy library', 'Analogie-Bibliothek', 'たとえカード', '비유 카드 모음', 'Bibliothèque d’analogies', 'Koleksi analogi'],
  '任務': ['Tasks', 'Aufgaben', 'Aufgaben', '작업', 'Tâches', 'Tugas'],
  '紀錄與覆盤': ['History & review', 'Verlauf & Rückblick', '記録と振り返り', '기록 및 복습', 'Historique et bilan', 'Riwayat & tinjauan'],
  '設定': ['Settings', 'Einstellungen', '設定', '설정', 'Paramètres', 'Pengaturan'],
  '個人成長工作台': ['Personal growth workspace', 'Arbeitsbereich für persönliches Wachstum', '個人成長ワークスペース', '개인 성장 워크스페이스', 'Espace de progression personnelle', 'Ruang belajar pribadi'],
  '個人空間': ['Personal space', 'Persönlicher Bereich', '個人スペース', '개인 공간', 'Espace personnel', 'Ruang pribadi'],
  'PERSONAL LEARNING RPG': ['PERSONAL LEARNING RPG', 'PERSÖNLICHES LERN-RPG', 'PERSONAL LEARNING RPG', 'PERSONAL LEARNING RPG', 'RPG D’APPRENTISSAGE PERSONNEL', 'RPG BELAJAR PRIBADI'],
  '今天也為一項能力留一點練習時間。': ['Set aside a little time to practice one skill today.', 'Nehmen Sie sich heute etwas Zeit, um eine Fähigkeit zu üben.', '今日もひとつのスキルを練習する時間を作りましょう。', '오늘도 한 가지 역량을 연습할 시간을 마련해 보세요.', 'Prenez un peu de temps aujourd’hui pour exercer une compétence.', 'Luangkan sedikit waktu hari ini untuk melatih satu keterampilan.'],
  '今天值得做什麼': ['What to focus on today', 'Was heute ansteht', '今日のおすすめ', '오늘 할 일', 'À faire aujourd’hui', 'Fokus hari ini'],
  '依技能狀態與任務安排提供可解釋的建議。': ['Recommendations are based on skill activity and your tasks.', 'Vorschläge richten sich nach Fähigkeiten und Aufgaben.', 'スキルの状態とタスクに基づいておすすめします。', '스킬 상태와 작업을 바탕으로 제안합니다.', 'Suggestions fondées sur vos compétences et vos tâches.', 'Saran berdasarkan aktivitas keterampilan dan tugas Anda.'],
  '最近活動': ['Recent activity', 'Letzte Aktivitäten', '最近のアクティビティ', '최근 활동', 'Activité récente', 'Aktivitas terbaru'],
  '技能狀態': ['Skill status', 'Kompetenzstatus', 'スキルの状態', '스킬 상태', 'État des compétences', 'Status keterampilan'],
  '累積經驗值': ['Total experience', 'Erfahrungspunkte gesamt', '累計経験値', '누적 경험치', 'Expérience cumulée', 'Total pengalaman'],
  '本週連續練習': ['Practice streak this week', 'Übungsserie diese Woche', '今週の連続練習', '이번 주 연속 연습', 'Série de pratique cette semaine', 'Rangkaian latihan minggu ini'],
  '已驗證類比': ['Verified analogies', 'Überprüfte Analogien', '検証済みのたとえ', '검증된 비유', 'Analogies vérifiées', 'Analogi terverifikasi'],
  '查看全部': ['View all', 'Alle ansehen', 'すべて表示', '모두 보기', 'Tout afficher', 'Lihat semua'],
  '查看全部任務': ['View all tasks', 'Alle Aufgaben ansehen', 'すべてのタスクを見る', '모든 작업 보기', 'Voir toutes les tâches', 'Lihat semua tugas'],
  '其他適合今天的任務': ['More tasks for today', 'Weitere Aufgaben für heute', '今日のその他のタスク', '오늘의 다른 작업', 'Autres tâches pour aujourd’hui', 'Tugas lain hari ini'],
  '最多兩項替代選擇': ['Up to two alternatives', 'Bis zu zwei Alternativen', '代替案は最大2件', '대체 작업 최대 2개', 'Jusqu’à deux alternatives', 'Maksimal dua alternatif'],
  '今日的練習提醒': ['Practice reminder', 'Übungserinnerung', '練習リマインダー', '연습 알림', 'Rappel de pratique', 'Pengingat latihan'],
  '現在可以回到今日任務，完成一小段練習。': ['Return to today’s tasks for a short practice session.', 'Kehren Sie zu den heutigen Aufgaben zurück und üben Sie kurz.', '今日のタスクに戻って、少し練習しましょう。', '오늘의 작업으로 돌아가 짧게 연습해 보세요.', 'Reprenez les tâches du jour pour une courte séance.', 'Kembali ke tugas hari ini untuk sesi latihan singkat.'],
  '每日站內提醒': ['Daily reminder', 'Tägliche Erinnerung', '毎日のリマインダー', '매일 알림', 'Rappel quotidien', 'Pengingat harian'],
  '調整提醒時間': ['Adjust reminder time', 'Erinnerungszeit anpassen', 'リマインダー時刻を変更', '알림 시간 조정', 'Régler l’heure du rappel', 'Atur waktu pengingat'],
  '把持續練習的能力，整理成看得見的成長。': ['Turn steady practice into visible progress.', 'Machen Sie aus regelmäßigem Üben sichtbare Fortschritte.', '継続的な練習を見える成長に変えましょう。', '꾸준한 연습을 눈에 보이는 성장으로 바꿔 보세요.', 'Transformez une pratique régulière en progrès visibles.', 'Ubah latihan rutin menjadi kemajuan yang terlihat.'],
  '新增領域': ['Add category', 'Bereich hinzufügen', '分野を追加', '분야 추가', 'Ajouter un domaine', 'Tambah kategori'],
  '新增技能': ['Add skill', 'Fähigkeit hinzufügen', 'スキルを追加', '스킬 추가', 'Ajouter une compétence', 'Tambah keterampilan'],
  '顯示封存項目': ['Show archived items', 'Archivierte Elemente anzeigen', 'アーカイブ項目を表示', '보관된 항목 표시', 'Afficher les éléments archivés', 'Tampilkan item arsip'],
  'XP 永久累積；活躍度只反映近期練習。': ['XP accumulates permanently; activity reflects recent practice.', 'XP bleibt erhalten; Aktivität zeigt das aktuelle Üben.', 'XPは蓄積され、活性度は最近の練習を示します。', 'XP는 계속 누적되며 활동도는 최근 연습을 반영합니다.', 'Les XP restent acquis ; l’activité reflète la pratique récente.', 'XP tersimpan permanen; aktivitas mencerminkan latihan terbaru.'],
  '技能需要回溫': ['Skill needs a refresh', 'Fähigkeit braucht Auffrischung', 'スキルの再練習が必要', '스킬 복습 필요', 'Compétence à réactiver', 'Keterampilan perlu dilatih kembali'],
  '類比卡庫': ['Analogy library', 'Analogie-Bibliothek', 'たとえカード', '비유 카드 모음', 'Bibliothèque d’analogies', 'Koleksi analogi'],
  '用熟悉的情境建立理解，也記下比喻的邊界。': ['Connect new ideas to familiar situations, and note where the analogy stops.', 'Verknüpfen Sie Neues mit vertrauten Situationen und halten Sie die Grenzen fest.', '身近な状況で理解を深め、たとえが当てはまらない点も記録します。', '익숙한 상황으로 개념을 이해하고 비유의 한계도 기록하세요.', 'Reliez les idées à des situations familières et notez les limites de l’analogie.', 'Pahami konsep lewat situasi akrab dan catat batas analoginya.'],
  '手動建立': ['Create manually', 'Manuell erstellen', '手動で作成', '직접 만들기', 'Créer manuellement', 'Buat manual'],
  'AI 生成草稿': ['Generate AI draft', 'KI-Entwurf erstellen', 'AIで下書きを作成', 'AI 초안 생성', 'Générer un brouillon IA', 'Buat draf AI'],
  '生成類比草稿': ['Generate analogy draft', 'Analogie-Entwurf erstellen', 'たとえの下書きを生成', '비유 초안 생성', 'Générer un brouillon d’analogie', 'Buat draf analogi'],
  '生成教學草稿': ['Generate lesson draft', 'Lernentwurf erstellen', '学習用の下書きを生成', '학습 초안 생성', 'Générer un brouillon de leçon', 'Buat draf materi belajar'],
  '想學習的知識點': ['Concept to learn', 'Lernkonzept', '学びたい知識', '배우고 싶은 개념', 'Concept à apprendre', 'Konsep yang ingin dipelajari'],
  '你熟悉的情境與其中元素': ['A familiar situation and its elements', 'Vertraute Situation und ihre Elemente', '身近な状況とその要素', '익숙한 상황과 구성 요소', 'Situation familière et ses éléments', 'Situasi yang akrab dan unsurnya'],
  'Gemini 會先分析知識點的核心機制，再用熟悉情境中的元素做逐項對照，並說明相似處與差異。': ['Gemini identifies the concept’s core mechanism, maps it to familiar elements, and explains similarities and differences.', 'Gemini analysiert den Kern des Konzepts, ordnet vertraute Elemente zu und erklärt Gemeinsamkeiten und Unterschiede.', 'Geminiが概念の仕組みを分析し、身近な要素と比較して共通点と違いを説明します。', 'Gemini가 개념의 핵심 원리를 분석하고 익숙한 요소와 비교해 공통점과 차이를 설명합니다.', 'Gemini analyse le mécanisme central, établit des correspondances et explique les ressemblances et différences.', 'Gemini menganalisis inti konsep, mencocokkan unsur yang akrab, serta menjelaskan persamaan dan perbedaannya.'],
  '描述你熟悉的人物、物品、規則或流程。Gemini 會根據這些資訊找出功能上合理的對照。': ['Describe familiar people, objects, rules, or processes. Gemini will find functional matches.', 'Beschreiben Sie vertraute Personen, Dinge, Regeln oder Abläufe. Gemini findet passende funktionale Entsprechungen.', '身近な人・物・ルール・手順を入力してください。Geminiが機能上の対応を見つけます。', '익숙한 인물, 물건, 규칙 또는 절차를 적어 주세요. Gemini가 기능적으로 대응되는 요소를 찾습니다.', 'Décrivez des personnes, objets, règles ou processus familiers. Gemini trouvera des correspondances fonctionnelles.', 'Jelaskan orang, benda, aturan, atau proses yang akrab. Gemini akan mencari padanan fungsional.'],
  '送出後，知識點與情境會透過 Firebase AI Logic 傳給 Gemini 產生草稿；草稿不會自動保存或確認。': ['Your concept and situation are sent to Gemini through Firebase AI Logic. Drafts are not saved or approved automatically.', 'Konzept und Situation werden über Firebase AI Logic an Gemini gesendet. Entwürfe werden nicht automatisch gespeichert.', '知識と状況をFirebase AI Logic経由でGeminiに送信します。下書きは自動保存されません。', '개념과 상황은 Firebase AI Logic을 통해 Gemini로 전송됩니다. 초안은 자동 저장되지 않습니다.', 'Le concept et la situation sont envoyés à Gemini via Firebase AI Logic. Les brouillons ne sont pas enregistrés automatiquement.', 'Konsep dan situasi dikirim ke Gemini melalui Firebase AI Logic. Draf tidak disimpan otomatis.'],
  '正在確認知識點的核心機制，並比對情境元素的實際功能…': ['Analyzing the concept and comparing the roles of the familiar elements…', 'Das Konzept wird analysiert und mit den vertrauten Elementen verglichen…', '概念の仕組みと身近な要素の役割を比較しています…', '개념의 원리와 익숙한 요소의 역할을 비교하는 중…', 'Analyse du concept et comparaison des éléments familiers…', 'Menganalisis konsep dan membandingkan peran unsur yang akrab…'],
  '先釐清知識點': ['Understand the concept first', 'Zuerst das Konzept verstehen', 'まず概念を確認', '개념 먼저 이해하기', 'Comprendre le concept', 'Pahami konsep terlebih dahulu'],
  '用熟悉情境對比': ['Compare with a familiar situation', 'Mit einer vertrauten Situation vergleichen', '身近な状況と比べる', '익숙한 상황과 비교하기', 'Comparer à une situation familière', 'Bandingkan dengan situasi yang akrab'],
  '逐項對照': ['Element-by-element mapping', 'Zuordnung im Einzelnen', '要素ごとの対応', '요소별 대응', 'Correspondances détaillées', 'Pemetaan tiap unsur'],
  '容易混淆': ['Common misconceptions', 'Häufige Missverständnisse', '混同しやすい点', '헷갈리기 쉬운 점', 'Confusions fréquentes', 'Hal yang sering tertukar'],
  '類比限制': ['Limits of the analogy', 'Grenzen der Analogie', 'たとえの限界', '비유의 한계', 'Limites de l’analogie', 'Batas analogi'],
  '換你想想': ['Think it through', 'Jetzt sind Sie dran', '考えてみましょう', '직접 생각해 보세요', 'À vous de réfléchir', 'Coba pikirkan'],
  '一句話記住': ['Remember it in one line', 'In einem Satz merken', 'ひとことで覚える', '한 문장으로 기억하기', 'À retenir en une phrase', 'Ingat dalam satu kalimat'],
  '適用邊界': ['Where the analogy stops', 'Grenzen der Anwendung', '当てはまらない点', '적용 한계', 'Limites d’application', 'Batas penerapan'],
  '情境對應': ['Situation mapping', 'Situationszuordnung', '状況との対応', '상황 대응', 'Correspondance avec la situation', 'Pemetaan situasi'],
  '帶例子走一次': ['Worked example', 'Beispiel Schritt für Schritt', '例を使って考える', '예제로 따라가기', 'Exemple guidé', 'Contoh langkah demi langkah'],
  '帶例子練習與記憶提示': ['Practice example & memory tip', 'Übungsbeispiel & Merkhilfe', '練習例と記憶のヒント', '연습 예시 및 기억 팁', 'Exemple et aide-mémoire', 'Contoh latihan & tips mengingat'],
  '手動建立一張卡，或產生 AI 草稿再自行確認。': ['Create a card or generate an AI draft to review.', 'Erstellen Sie eine Karte oder prüfen Sie einen KI-Entwurf.', 'カードを作成するか、AIの下書きを確認しましょう。', '카드를 만들거나 AI 초안을 생성해 확인하세요.', 'Créez une carte ou vérifiez un brouillon IA.', 'Buat kartu atau periksa draf AI.'],
  '搜尋概念、情境或標籤': ['Search concepts, situations, or tags', 'Konzepte, Situationen oder Tags suchen', '概念・状況・タグを検索', '개념, 상황 또는 태그 검색', 'Rechercher concepts, situations ou tags', 'Cari konsep, situasi, atau tag'],
  '全部狀態': ['All statuses', 'Alle Status', 'すべての状態', '모든 상태', 'Tous les statuts', 'Semua status'],
  '全部技能': ['All skills', 'Alle Fähigkeiten', 'すべてのスキル', '모든 스킬', 'Toutes les compétences', 'Semua keterampilan'],
  '草稿': ['Draft', 'Entwurf', '下書き', '초안', 'Brouillon', 'Draf'],
  '已整理': ['Organized', 'Überarbeitet', '整理済み', '정리됨', 'Organisé', 'Tersusun'],
  '已驗證': ['Verified', 'Geprüft', '検証済み', '검증됨', 'Vérifié', 'Terverifikasi'],
  '任務標題': ['Task title', 'Aufgabentitel', 'タスク名', '작업 제목', 'Titre de la tâche', 'Judul tugas'],
  '任務說明': ['Task description', 'Aufgabenbeschreibung', 'タスクの説明', '작업 설명', 'Description de la tâche', 'Deskripsi tugas'],
  '關聯技能': ['Related skill', 'Zugehörige Fähigkeit', '関連スキル', '관련 스킬', 'Compétence associée', 'Keterampilan terkait'],
  '任務類型': ['Task type', 'Aufgabentyp', 'タスクの種類', '작업 유형', 'Type de tâche', 'Jenis tugas'],
  '難度': ['Difficulty', 'Schwierigkeit', '難易度', '난이도', 'Difficulté', 'Tingkat kesulitan'],
  '簡單': ['Easy', 'Einfach', '簡単', '쉬움', 'Facile', 'Mudah'],
  '中等': ['Medium', 'Mittel', '中級', '보통', 'Moyen', 'Sedang'],
  '困難': ['Hard', 'Schwer', '難しい', '어려움', 'Difficile', 'Sulit'],
  '預估時間（分鐘）': ['Estimated time (minutes)', 'Geschätzte Zeit (Minuten)', '予想時間（分）', '예상 시간(분)', 'Durée estimée (minutes)', 'Perkiraan waktu (menit)'],
  '截止日期': ['Due date', 'Fälligkeitsdatum', '期限', '마감일', 'Date limite', 'Tenggat'],
  '待辦': ['To do', 'Offen', '未着手', '할 일', 'À faire', 'Belum dikerjakan'],
  '已完成': ['Completed', 'Erledigt', '完了', '완료', 'Terminé', 'Selesai'],
  '進行中': ['In progress', 'In Bearbeitung', '進行中', '진행 중', 'En cours', 'Sedang berlangsung'],
  '封存': ['Archive', 'Archivieren', 'アーカイブ', '보관', 'Archiver', 'Arsipkan'],
  '恢復': ['Restore', 'Wiederherstellen', '復元', '복원', 'Restaurer', 'Pulihkan'],
  '新增任務': ['Add task', 'Aufgabe hinzufügen', 'タスクを追加', '작업 추가', 'Ajouter une tâche', 'Tambah tugas'],
  '開始練習': ['Start practice', 'Übung starten', '練習を始める', '연습 시작', 'Commencer la pratique', 'Mulai latihan'],
  '記錄練習': ['Log practice', 'Übung protokollieren', '練習を記録', '연습 기록', 'Consigner la pratique', 'Catat latihan'],
  '搜尋任務或技能': ['Search tasks or skills', 'Aufgaben oder Fähigkeiten suchen', 'タスクやスキルを検索', '작업 또는 스킬 검색', 'Rechercher tâches ou compétences', 'Cari tugas atau keterampilan'],
  '紀錄與覆盤': ['History & review', 'Verlauf & Rückblick', '記録と振り返り', '기록 및 복습', 'Historique et bilan', 'Riwayat & tinjauan'],
  '回顧練習、XP 與技能活躍趨勢。': ['Review practice, XP, and skill activity over time.', 'Sehen Sie Übung, XP und Kompetenzaktivität im Verlauf.', '練習・XP・スキルの活動状況を振り返ります。', '연습, XP 및 스킬 활동 추이를 확인하세요.', 'Suivez la pratique, les XP et l’activité des compétences.', 'Tinjau latihan, XP, dan aktivitas keterampilan.'],
  '開始日期': ['Start date', 'Startdatum', '開始日', '시작일', 'Date de début', 'Tanggal mulai'],
  '結束日期': ['End date', 'Enddatum', '終了日', '종료일', 'Date de fin', 'Tanggal selesai'],
  '清除篩選': ['Clear filters', 'Filter löschen', 'フィルターを解除', '필터 지우기', 'Effacer les filtres', 'Hapus filter'],
  '近七日練習': ['Practice in the last 7 days', 'Übung der letzten 7 Tage', '過去7日間の練習', '최근 7일 연습', 'Pratique des 7 derniers jours', 'Latihan 7 hari terakhir'],
  '技能活躍比例': ['Active skill ratio', 'Aktive Fähigkeiten', 'スキルの活動率', '스킬 활동 비율', 'Taux d’activité des compétences', 'Rasio keterampilan aktif'],
  '練習紀錄': ['Practice history', 'Übungsverlauf', '練習記録', '연습 기록', 'Historique de pratique', 'Riwayat latihan'],
  '本週有效練習': ['Practice days this week', 'Übungstage diese Woche', '今週の練習日数', '이번 주 연습 일수', 'Jours de pratique cette semaine', 'Hari latihan minggu ini'],
  '設定': ['Settings', 'Einstellungen', '設定', '설정', 'Paramètres', 'Pengaturan'],
  '調整提醒、計分與個人偏好。': ['Manage reminders, scoring, and preferences.', 'Verwalten Sie Erinnerungen, Punkte und Einstellungen.', 'リマインダー、スコア、設定を管理します。', '알림, 점수 및 환경설정을 관리합니다.', 'Gérez les rappels, les scores et les préférences.', 'Atur pengingat, skor, dan preferensi.'],
  '個人偏好': ['Personal preferences', 'Persönliche Einstellungen', '個人設定', '개인 환경설정', 'Préférences personnelles', 'Preferensi pribadi'],
  '儲存設定': ['Save settings', 'Einstellungen speichern', '設定を保存', '설정 저장', 'Enregistrer', 'Simpan pengaturan'],
  '儲存草稿': ['Save draft', 'Entwurf speichern', '下書きを保存', '초안 저장', 'Enregistrer le brouillon', 'Simpan draf'],
  '建立類比卡': ['Create analogy card', 'Analogie-Karte erstellen', 'たとえカードを作成', '비유 카드 만들기', 'Créer une carte d’analogie', 'Buat kartu analogi'],
  '手動建立': ['Create manually', 'Manuell erstellen', '手動で作成', '직접 만들기', 'Créer manuellement', 'Buat manual'],
  '任務': ['Tasks', 'Aufgaben', 'タスク', '작업', 'Tâches', 'Tugas'],
  '技能名稱': ['Skill name', 'Name der Fähigkeit', 'スキル名', '스킬 이름', 'Nom de la compétence', 'Nama keterampilan'],
  '所屬領域': ['Category', 'Bereich', '分野', '분야', 'Domaine', 'Kategori'],
  '領域名稱': ['Category name', 'Bereichsname', '分野名', '분야 이름', 'Nom du domaine', 'Nama kategori'],
  '領域描述': ['Category description', 'Bereichsbeschreibung', '分野の説明', '분야 설명', 'Description du domaine', 'Deskripsi kategori'],
  '每日提醒時間': ['Daily reminder time', 'Tägliche Erinnerungszeit', '毎日のリマインダー時刻', '매일 알림 시간', 'Heure du rappel quotidien', 'Waktu pengingat harian'],
  '啟用站內提醒': ['Enable in-app reminders', 'In-App-Erinnerungen aktivieren', 'アプリ内リマインダーを有効化', '앱 내 알림 사용', 'Activer les rappels intégrés', 'Aktifkan pengingat dalam aplikasi'],
  '取消': ['Cancel', 'Abbrechen', 'キャンセル', '취소', 'Annuler', 'Batal'],
  '確認': ['Confirm', 'Bestätigen', '確認', '확인', 'Confirmer', 'Konfirmasi'],
  '編輯': ['Edit', 'Bearbeiten', '編集', '편집', 'Modifier', 'Edit'],
  '詳情': ['Details', 'Details', '詳細', '세부 정보', 'Détails', 'Detail'],
  '關閉': ['Close', 'Schließen', '閉じる', '닫기', 'Fermer', 'Tutup'],
  '搜尋任務、技能或類比': ['Search tasks, skills, or analogies', 'Aufgaben, Fähigkeiten oder Analogien suchen', 'タスク、スキル、たとえを検索', '작업, 스킬 또는 비유 검색', 'Rechercher tâches, compétences ou analogies', 'Cari tugas, keterampilan, atau analogi'],
  '學習者 · 示範模式': ['Learner · Demo mode', 'Lernende · Demo-Modus', '学習者 · デモ', '학습자 · 데모 모드', 'Apprenant · Mode démo', 'Pembelajar · Mode demo'],
  '登出示範帳號': ['Sign out of demo', 'Demo abmelden', 'デモからログアウト', '데모 로그아웃', 'Quitter le mode démo', 'Keluar dari demo'],
  '使用 Google 登入（模擬）': ['Sign in with Google (demo)', 'Mit Google anmelden (Demo)', 'Googleでログイン（デモ）', 'Google 로그인(데모)', 'Connexion Google (démo)', 'Masuk dengan Google (demo)'],
  '前端展示模式，不會連接 Google 或 Firebase。': ['Preview mode. Google and Firebase are not connected.', 'Vorschaumodus. Google und Firebase sind nicht verbunden.', 'プレビュー版です。GoogleとFirebaseには接続しません。', '미리보기 모드입니다. Google 및 Firebase에 연결되지 않습니다.', 'Mode aperçu. Google et Firebase ne sont pas connectés.', 'Mode pratinjau. Google dan Firebase tidak terhubung.'],
  '把理解，變成': ['Turn understanding into', 'Verständnis wird zu', '理解を', '이해를', 'Transformez la compréhension en', 'Ubah pemahaman menjadi'],
  '看得見的成長。': ['visible progress.', 'sichtbarem Fortschritt.', '目に見える成長へ。', '눈에 보이는 성장으로.', 'progrès visibles.', 'pertumbuhan nyata.'],
  '用熟悉的類比理解新概念，完成一段練習，累積自己的技能經驗。': ['Learn new ideas through familiar analogies, practice, and build skill experience.', 'Lernen Sie Neues mit vertrauten Analogien, üben Sie und sammeln Sie Erfahrung.', '身近なたとえで新しい概念を理解し、練習して経験を積みましょう。', '익숙한 비유로 새 개념을 이해하고 연습하며 경험을 쌓으세요.', 'Comprenez de nouvelles idées grâce à des analogies familières et progressez.', 'Pelajari konsep baru lewat analogi akrab, berlatih, dan kumpulkan pengalaman.'],
  '類比靈感': ['Analogy insight', 'Analogie-Idee', 'たとえのヒント', '비유 아이디어', 'Inspiration d’analogie', 'Inspirasi analogi'],
  '建立第一張類比卡': ['Create your first analogy card', 'Erstellen Sie Ihre erste Analogie-Karte', '最初のたとえカードを作る', '첫 비유 카드 만들기', 'Créez votre première carte', 'Buat kartu analogi pertama'],
  '還沒有待辦任務': ['No tasks to do yet', 'Noch keine offenen Aufgaben', '未着手のタスクはありません', '할 일이 없습니다', 'Aucune tâche à faire', 'Belum ada tugas'],
  '還沒有領域': ['No categories yet', 'Noch keine Bereiche', '分野がありません', '분야가 없습니다', 'Aucun domaine', 'Belum ada kategori'],
  '還沒有類比卡': ['No analogy cards yet', 'Noch keine Analogie-Karten', 'たとえカードがありません', '비유 카드가 없습니다', 'Aucune carte d’analogie', 'Belum ada kartu analogi'],
  '沒有找到符合的任務、技能或類比。': ['No matching tasks, skills, or analogies found.', 'Keine passenden Aufgaben, Fähigkeiten oder Analogien gefunden.', '一致するタスク・スキル・たとえはありません。', '일치하는 작업, 스킬 또는 비유가 없습니다.', 'Aucun résultat correspondant.', 'Tidak ada tugas, keterampilan, atau analogi yang cocok.'],
  '讓每天的下一步清楚、簡單。': ['Make your next step clear and simple every day.', 'Machen Sie den nächsten Schritt jeden Tag klar und einfach.', '毎日の次の一歩を明確でシンプルに。', '매일 다음 단계를 명확하고 간단하게.', 'Clarifiez et simplifiez votre prochaine étape.', 'Buat langkah berikutnya jelas dan sederhana setiap hari.'],
  '今天也為一項能力留一點練習時間。': ['Set aside time to practice one skill today.', 'Nehmen Sie sich heute Zeit, eine Fähigkeit zu üben.', '今日もひとつのスキルを練習しましょう。', '오늘 한 가지 역량을 연습해 보세요.', 'Prenez le temps d’exercer une compétence aujourd’hui.', 'Luangkan waktu untuk melatih satu keterampilan hari ini.'],
  '把持續練習的能力，整理成看得見的成長。': ['Turn consistent practice into visible growth.', 'Machen Sie aus regelmäßigem Üben sichtbares Wachstum.', '継続的な練習を見える成長に。', '꾸준한 연습을 눈에 보이는 성장으로.', 'Transformez une pratique régulière en progrès visibles.', 'Ubah latihan rutin menjadi pertumbuhan yang terlihat.'],
  '用熟悉的情境建立理解，也記下比喻的邊界。': ['Build understanding with familiar situations and note where the analogy ends.', 'Nutzen Sie vertraute Situationen zum Verstehen und halten Sie die Grenzen der Analogie fest.', '身近な状況で理解し、たとえの限界も記録しましょう。', '익숙한 상황으로 이해하고 비유의 한계도 기록하세요.', 'Comprenez grâce à des situations familières et notez les limites de l’analogie.', 'Pahami lewat situasi akrab dan catat batas analoginya.'],
  '安排一段今天真的做得到的練習。': ['Plan a practice session you can realistically do today.', 'Planen Sie eine Übung, die Sie heute wirklich schaffen können.', '今日できる練習をひとつ計画しましょう。', '오늘 실제로 할 수 있는 연습을 계획하세요.', 'Planifiez un exercice réalisable aujourd’hui.', 'Rencanakan latihan yang benar-benar bisa dilakukan hari ini.'],
  '回顧練習、XP 與技能活躍趨勢。': ['Review practice, XP, and skill activity over time.', 'Sehen Sie Übung, XP und Kompetenzaktivität im Verlauf.', '練習・XP・スキルの活動状況を振り返ります。', '연습, XP 및 스킬 활동 추이를 확인하세요.', 'Suivez la pratique, les XP et l’activité des compétences.', 'Tinjau latihan, XP, dan aktivitas keterampilan.'],
  '個人偏好': ['Personal preferences', 'Persönliche Einstellungen', '個人設定', '개인 환경설정', 'Préférences personnelles', 'Preferensi pribadi'],
  '時間與日期會依你的時區呈現。': ['Times and dates use your selected time zone.', 'Uhrzeiten und Datumsangaben richten sich nach Ihrer Zeitzone.', '時刻と日付は選択したタイムゾーンで表示されます。', '시간과 날짜는 선택한 시간대를 기준으로 표시됩니다.', 'Les dates et heures suivent votre fuseau horaire.', 'Waktu dan tanggal mengikuti zona waktu pilihan Anda.'],
  '外觀與語言': ['Appearance & language', 'Darstellung & Sprache', '外観と言語', '화면 및 언어', 'Apparence et langue', 'Tampilan & bahasa'],
  '調整提醒、計分與個人偏好。': ['Manage reminders, scoring, and preferences.', 'Verwalten Sie Erinnerungen, Punkte und Einstellungen.', 'リマインダー、スコア、設定を管理します。', '알림, 점수 및 환경설정을 관리합니다.', 'Gérez les rappels, les scores et les préférences.', 'Atur pengingat, skor, dan preferensi.'],
  '最近 7 天': ['Last 7 days', 'Letzte 7 Tage', '過去7日間', '최근 7일', '7 derniers jours', '7 hari terakhir'],
  '今日的練習提醒': ['Practice reminder', 'Übungserinnerung', '練習リマインダー', '연습 알림', 'Rappel de pratique', 'Pengingat latihan'],
  '啟用站內提醒': ['Enable in-app reminders', 'In-App-Erinnerungen aktivieren', 'アプリ内リマインダーを有効化', '앱 내 알림 사용', 'Activer les rappels intégrés', 'Aktifkan pengingat dalam aplikasi'],
  '儲存設定': ['Save settings', 'Einstellungen speichern', '設定を保存', '설정 저장', 'Enregistrer', 'Simpan pengaturan'],
  '資料管理': ['Data management', 'Datenverwaltung', 'データ管理', '데이터 관리', 'Gestion des données', 'Pengelolaan data'],
  '匯出 JSON': ['Export JSON', 'JSON exportieren', 'JSONを書き出す', 'JSON 내보내기', 'Exporter JSON', 'Ekspor JSON'],
  '重設示範資料': ['Reset demo data', 'Demodaten zurücksetzen', 'デモデータをリセット', '데모 데이터 초기화', 'Réinitialiser les données de démo', 'Atur ulang data demo'],
  '清除示範帳號資料': ['Clear demo account data', 'Demokontodaten löschen', 'デモアカウントのデータを消去', '데모 계정 데이터 삭제', 'Effacer les données du compte démo', 'Hapus data akun demo'],
  '時間與日期會依你的時區呈現。': ['Times and dates use your selected time zone.', 'Uhrzeiten und Datumsangaben richten sich nach Ihrer Zeitzone.', '時刻と日付は選択したタイムゾーンで表示されます。', '시간과 날짜는 선택한 시간대를 기준으로 표시됩니다.', 'Les dates et heures suivent votre fuseau horaire.', 'Waktu dan tanggal mengikuti zona waktu pilihan Anda.'],
  '示範模式 · 資料保存在此瀏覽器': ['Demo mode · Data is saved in this browser', 'Demomodus · Daten werden in diesem Browser gespeichert', 'デモモード · データはこのブラウザーに保存されます', '데모 모드 · 데이터는 이 브라우저에 저장됩니다', 'Mode démo · données enregistrées dans ce navigateur', 'Mode demo · data disimpan di browser ini'],
  '今日儀表板': ['Dashboard', 'Dashboard', '今日のダッシュボード', '오늘 대시보드', 'Tableau de bord', 'Dasbor'],
  '技能狀態': ['Skill status', 'Kompetenzstatus', 'スキルの状態', '스킬 상태', 'État des compétences', 'Status keterampilan'],
  '累積經驗值': ['Total experience', 'Erfahrungspunkte gesamt', '累計経験値', '누적 경험치', 'Expérience cumulée', 'Total pengalaman'],
  '已驗證類比': ['Verified analogies', 'Überprüfte Analogien', '検証済みのたとえ', '검증된 비유', 'Analogies vérifiées', 'Analogi terverifikasi'],
  '今日值得做什麼': ['What to focus on today', 'Was heute ansteht', '今日のおすすめ', '오늘 할 일', 'À faire aujourd’hui', 'Fokus hari ini'],
  '最近活動': ['Recent activity', 'Letzte Aktivitäten', '最近のアクティビティ', '최근 활동', 'Activité récente', 'Aktivitas terbaru'],
  '今日首選': ['Top pick today', 'Empfehlung für heute', '今日のおすすめ', '오늘의 추천', 'Priorité du jour', 'Pilihan utama hari ini'],
  '今日推薦': ['Recommended today', 'Heute empfohlen', '今日のおすすめ', '오늘의 추천', 'Recommandé aujourd’hui', 'Rekomendasi hari ini'],
  '今日已記錄': ['Logged today', 'Heute protokolliert', '今日の記録', '오늘 기록', 'Enregistré aujourd’hui', 'Dicatat hari ini'],
  '任務選項': ['Task options', 'Aufgabenoptionen', 'タスクのオプション', '작업 옵션', 'Options de tâche', 'Opsi tugas'],
  '新增領域': ['Add category', 'Bereich hinzufügen', '分野を追加', '분야 추가', 'Ajouter un domaine', 'Tambah kategori'],
  '新增技能': ['Add skill', 'Fähigkeit hinzufügen', 'スキルを追加', '스킬 추가', 'Ajouter une compétence', 'Tambah keterampilan'],
  '顯示封存項目': ['Show archived items', 'Archivierte Elemente anzeigen', 'アーカイブ項目を表示', '보관된 항목 표시', 'Afficher les éléments archivés', 'Tampilkan item arsip'],
  '搜尋概念、情境或標籤': ['Search concepts, situations, or tags', 'Konzepte, Situationen oder Tags suchen', '概念・状況・タグを検索', '개념, 상황 또는 태그 검색', 'Rechercher concepts, situations ou tags', 'Cari konsep, situasi, atau tag'],
  '全部狀態': ['All statuses', 'Alle Status', 'すべての状態', '모든 상태', 'Tous les statuts', 'Semua status'],
  '全部技能': ['All skills', 'Alle Fähigkeiten', 'すべてのスキル', '모든 스킬', 'Toutes les compétences', 'Semua keterampilan'],
  '沒有符合篩選條件的紀錄，請調整日期、技能或任務。': ['No records match. Adjust the date, skill, or task filters.', 'Keine passenden Einträge. Passen Sie Datums-, Fähigkeits- oder Aufgabenfilter an.', '該当する記録がありません。日付・スキル・タスクの条件を変更してください。', '조건에 맞는 기록이 없습니다. 날짜, 스킬 또는 작업 필터를 조정하세요.', 'Aucun résultat. Modifiez les filtres de date, compétence ou tâche.', 'Tidak ada catatan yang cocok. Sesuaikan filter tanggal, keterampilan, atau tugas.'],
  '完成一段練習後，活動紀錄會顯示在這裡。': ['Your activity will appear here after you complete a practice session.', 'Nach einer Übung wird Ihre Aktivität hier angezeigt.', '練習を完了すると、ここに記録が表示されます。', '연습을 완료하면 활동 기록이 여기에 표시됩니다.', 'Votre activité apparaîtra ici après une séance.', 'Aktivitas Anda akan muncul di sini setelah menyelesaikan latihan.'],
  '關閉': ['Close', 'Schließen', '閉じる', '닫기', 'Fermer', 'Tutup'],
  '設定已保存': ['Settings saved', 'Einstellungen gespeichert', '設定を保存しました', '설정을 저장했습니다', 'Paramètres enregistrés', 'Pengaturan tersimpan'],
  '技能樹': ['Skill tree', 'Kompetenzbaum', 'スキルツリー', '스킬 트리', 'Arbre de compétences', 'Pohon keterampilan'],
  '類比卡庫': ['Analogy library', 'Analogie-Bibliothek', 'たとえカード', '비유 카드 모음', 'Bibliothèque d’analogies', 'Koleksi analogi'],
  '早安，': ['Good morning, ', 'Guten Morgen, ', 'おはようございます、', '좋은 아침이에요, ', 'Bonjour, ', 'Selamat pagi, '],
};

const localeIndex = Object.fromEntries(LANGUAGE_OPTIONS.map(([code], index) => [code, index - 1]));
const sortedPhrases = Object.entries(phrases).sort((a, b) => b[0].length - a[0].length);

export function translateText(value, language = 'zh-TW') {
  const index = localeIndex[language];
  if (index === undefined || index < 0 || !value) return value;
  const exact = phrases[value.trim()];
  if (exact) {
    const leading = value.match(/^\s*/)?.[0] || '';
    const trailing = value.match(/\s*$/)?.[0] || '';
    return `${leading}${exact[index]}${trailing}`;
  }
  let translated = value;
  for (const [source, options] of sortedPhrases) {
    if (source.length < 4 && source !== '早安，') continue;
    if (translated.includes(source)) translated = translated.replaceAll(source, options[index]);
  }
  return translated;
}

export function translateRenderedApp(root, language) {
  if (!root || language === 'zh-TW' || localeIndex[language] === undefined) return;
  const ownerDocument = root.ownerDocument || document;
  const walker = ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement?.closest('.analogy-summary, .teaching-card-details, .ai-teaching-preview, textarea, input')) continue;
    node.nodeValue = translateText(node.nodeValue, language);
  }
  for (const element of root.querySelectorAll('[placeholder], [aria-label], [title]')) {
    for (const attribute of ['placeholder', 'aria-label', 'title']) {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, translateText(value, language));
    }
  }
}
