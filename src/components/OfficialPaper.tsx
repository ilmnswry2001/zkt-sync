import { QRCodeSVG } from "qrcode.react";
import logo from "@/assets/attendance-karrar.png";
import { readWorkspaceName } from "@/lib/workspace-name";
import {
  type Doc,
  type Row,
  labels,
  kinds,
  money,
  stamp,
  total,
  words,
} from "@/lib/official-letters";
import {css} from "@/lib/official-print";

function Heading({
  refNo,
  date,
  organization,
}: {
  refNo: string;
  date: string;
  organization?: string;
}) {
  return (
    <header>
      <div>
        <strong>{organization || readWorkspaceName()}</strong>الكتب والموافقات الإلكترونية
      </div>
      <img src={logo} alt="شعار الشركة" />
      <div>
        العدد <bdi>{refNo}</bdi>
        <br />
        التاريخ <bdi>{date}</bdi>
      </div>
    </header>
  );
}
export function Paper({ doc: b, limited = false }: { doc: Doc; limited?: boolean }) {
  const signed =
    b.events?.filter(
      (e) => e.version === b.version && ["submit", "sign", "approve"].includes(e.action),
    ) ?? [];
  const final = signed.some((e) => e.action === "approve");
  const financial = b.kind !== "memo";
  return (
    <article className="letter-paper">
      <style>{css}</style>
      <Heading refNo={b.ref ?? "مسودة"} date={b.issued} organization={b.organization} />
      {(!final || limited) && (
        <aside>
          {limited
            ? "مقتطف خاص بالقسم · لا يمثل كامل الكتاب"
            : "نسخة غير معتمدة · " + labels[b.stage]}
        </aside>
      )}
      <h2>{b.title}</h2>
      <h3>م / {b.subject}</h3>
      <b>إلى / {b.destination}</b>
      <p>{b.body}</p>
      {financial && (
        <div>
          الاستحقاق <bdi>{b.due.slice(0, 7)}</bdi> ·
          {b.separate ? "صرف مستقل" : "مسير " + b.target.slice(0, 7)}
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>ت</th>
            <th>الرقم</th>
            <th>اسم الموظف</th>
            <th>الصفة الوظيفية والقسم</th>
            {financial && <th>المبلغ د.ع</th>}
          </tr>
        </thead>
        <tbody>
          {b.items.map((i, j) => (
            <tr key={i.employee}>
              <td>{j + 1}</td>
              <td>{i.emp_no}</td>
              <td>
                {i.name}
                {i.note && <div>{i.note}</div>}
              </td>
              <td>
                {i.position} · {i.department}
              </td>
              {financial && <td dir="ltr">{money(i.amount)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {financial && (
        <div className="amount">
          <strong>
            {limited ? "مجموع القسم" : "الإجمالي"} {money(total(b))} د.ع
          </strong>
          <small>{words(total(b))}</small>
        </div>
      )}
      {b.notes && <p>{b.notes}</p>}
      {!!b.files?.length && <small>المرفقات {b.files.map((f) => f.filename).join(" · ")}</small>}
      <div className="signatures">
        {signed.map((e) => (
          <div className="sign" key={e.id}>
            {e.action === "submit" ? "مقدم الكتاب" : labels[e.action]}{" "}
            {b.items.find((i) => i.dept === e.dept)?.department}
            <br />
            <b>{e.signer}</b>
            <br />
            {stamp(e.at)}
          </div>
        ))}
      </div>
      <footer>
        الإصدار {b.version ?? 1} · {final ? "معتمد إلكترونياً" : "للمراجعة"}{" "}
        {final && b.id && (
          <>
            <span>للتحقق عبر الحساب المخوّل</span>
            <QRCodeSVG size={64} value={location.origin + "/official-letters#" + b.id} />
          </>
        )}
      </footer>
    </article>
  );
}
export function Register({ rows, date }: { rows: Row[]; date: string }) {
  return (
    <article className="letter-paper">
      <style>{css}</style>
      <Heading refNo="كشف الملحق" date={date} />
      <h2>كشف ملحق الرواتب والإضافات</h2>
      <table>
        <thead>
          <tr>
            {[
              "المرجع",
              "الكتاب",
              "النوع",
              "الاستحقاق",
              "الصرف",
              "الموظف",
              "القسم",
              "الحالة",
              "المبلغ د.ع",
            ].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id + x.employee}>
              {[
                x.serial,
                x.title,
                kinds[x.kind],
                x.due.slice(0, 7),
                x.separate ? "مستقل" : x.target.slice(0, 7),
                x.emp_no + " · " + x.name,
                x.department,
                labels[x.stage],
                money(x.amount),
              ].map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="amount">
        إجمالي النتائج حسب التصفية {money(rows.reduce((n, x) => n + x.amount, 0))} د.ع
      </div>
    </article>
  );
}
