type Row = (string | number | Date | null | undefined)[];
function records(rows: Row[], columns: string[]) {
  const [head, ...body] = rows;
  const indexes = columns.map(name => head?.findIndex(v => String(v).trim() === name) ?? -1);
  if (indexes.includes(-1)) throw Error("عمود مفقود: " + columns[indexes.indexOf(-1)]);
  return body.filter(row => row.some(v => v != null && v !== "")).map(row =>
    indexes.map(i => {
      const v = row[i];
      return v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").trim();
    })
  );
}

export function parsePlans(headers: Row[], details: Row[]) {
  const plans = new Map<string, {id:string; date:string; location:string; project:string; notes:string; jobs:Map<string,number>; count:number}>();
  for (const [id,date,location,project,execution,activities,notes,engineer] of records(headers,
    ["رقم الخطة","التاريخ","الموقع","وصف المشروع","موقع التنفيذ","فعاليات اليوم","ملاحظات اليوم","المهندس"])) {
    if (!id || plans.has(id) || !project || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)
      throw Error("رقم مكرر أو بيانات خطة غير صالحة " + id);
    plans.set(id,{id,date,location,project,jobs:new Map(),count:0,
      notes:[`[Excel ${id}]`,project,location,execution,engineer,activities,notes].filter(v=>v && v!=="-").join("\n")});
  }
  for (const [id,category,raw,qty,note] of records(details,
    ["رقم الخطة","الفئة","العنصر","الكمية","ملاحظات المهندس"])) {
    const plan = plans.get(id);
    const name = raw.split(/\r?\n/)[0].trim();
    if (!plan || !name || !category || !/^[1-9]\d{0,8}$/.test(qty)) throw Error("راجع بيانات البند أو كميته في " + id + " " + name);
    plan.count++;
    if (category === "الوظائف") plan.jobs.set(name,(plan.jobs.get(name) ?? 0)+Number(qty));
    if (category !== "الوظائف" || (note && note !== "--"))
      plan.notes += `\n${category} • ${name} × ${qty} ${note === "--" ? "" : note}`;
  }
  if (!plans.size) throw Error("لا توجد خطط في الملف");
  return Array.from(plans.values());
}

export async function readPlans(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5*1024*1024) throw Error("اختر ملف xlsx بحجم لا يتجاوز 5 ميغابايت");
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  function rows(name:string) {
    const sheet = book.getWorksheet(name);
    if (!sheet || sheet.rowCount > 10001 || sheet.columnCount > 100) throw Error("راجع اسم الورقة وحجمها: " + name);
    const data: Row[] = [];
    sheet.eachRow(row => {
      const values: Row = [];
      row.eachCell((cell,i) => {
        if (cell.formula || cell.type === 6) throw Error("استخدم قيماً ثابتة في " + name);
        values[i-1] = cell.value instanceof Date ? cell.value : cell.text;
      });
      data.push(values);
    });
    return data;
  }
  return parsePlans(rows("خطط الأعمال"),rows("تفاصيل البنود"));
}
