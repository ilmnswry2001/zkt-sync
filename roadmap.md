# مراحل تطوير الأقسام حسب ترتيب عماد
مرجع تسلسل العمل هو المراحل أدناه. بنود التحقق التقنية مستقلة عن ترقيم المراحل. لا يعني ترتيب المراحل اكتمال كل الربط التشغيلي.

1. الجداول المشتركة وحالات المستندات ومنظومة الطباعة
2. الموظفون والأرشفة والتوظيف والشهادات
3. الاستمارات والمخالفات والمكافآت والإجازات
4. الخطط والتقارير اليومية والشفتات والتكاليف
5. السائقون والمركبات والوقود ونقل الموظفين — نُفّذت دفعة الواجهات والطباعة، وتفاصيل حدود الفحص في PROGRESS.md
6. الفيز والتذاكر ومتابعة الأجانب — تبويب الموظفين وكشوف السفر، يتطلب تفعيل ترحيل employee_travel
7. المحادثات والمهام والوصف الوظيفي والتكامل النهائي — ربط مسودة المراسلة بالمهام وكشوف الطباعة وإصدارات الوصف الوظيفي. تبقى تجربة التكامل بحسابات مصرح بها بعد التفعيل

# Tasks
- [x] Redesign workshop report PDFs with compact specialty statistics.
- [x] Redesign final plan PDF exports across plan screens.
- [x] Allow selecting any system employee with 50 specialty-ranked suggestions and full-directory search.
- [ ] Verify employee selection and visually inspect exported reports.
- [ ] Fix duplicate file punches without changing attendance totals.
- [ ] Route uploaded and historical device movements into verification records, retaining unmatched IDs and duplicates.
- [ ] Run focused tests and verify the authenticated records view.
## Movement archiving
- [x] Reconcile existing warehouse migration objects without deleting data (owner approved), then apply logical movement archiving and admin settings.
- [x] Verify database rules and settings interface after the migration blocker is resolved (isolated archive test and authenticated settings check; no live archive execution).
## Current development priorities
- [x] Extend existing read-only plan/biometric matching to distinguish attendance at the assigned site from another site or an unknown device location; verify rules and interface (planning and attendance entries, synthetic movements, mobile and error states).

## Selected security fixes — 2026-12-31
- [x] Fix and verify selected identity, permission-probe, audit integrity, workshop attendance, monthly report, push ownership and ticket access findings; update only selected finding statuses (15 grouped issues fixed).
- [ ] Await owner confirmation before restricting self-payroll additions/rates/recalculation and archived/inactive movement/workshop visibility (4 grouped issues remain).
