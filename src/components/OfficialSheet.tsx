import type { ReactNode } from "react";
import { readWorkspaceName } from "@/lib/workspace-name";

export function OfficialSheet({
  title,
  date,
  en = false,
  children,
  reference,
  signatures,
}: {
  title: string;
  date: string;
  en?: boolean;
  children: ReactNode;
  reference?: string;
  signatures: string[];
}) {
  return (
    <article className="official" dir={en ? "ltr" : "rtl"} lang={en ? "en" : "ar"}>
      <section>
        <header>
          <div>
            <strong>{readWorkspaceName()}</strong>
            <span>{en ? "Human Resources" : "إدارة الموارد البشرية"}</span>
          </div>
          <img src="/icons/icon-192.png" width="56" height="56" alt="" />
          <div>
            <bdi>{date}</bdi>
            <span>{en ? "Personnel records" : "شؤون الموظفين"}</span>
          </div>
        </header>
        <h1>{title}</h1>
        {children}
        <div className="endorsements">
          {reference && (
            <small>
              {en ? "Record ID" : "مرجع السجل"}　<bdi>{reference}</bdi>
            </small>
          )}
          <div className="signatures">
            {signatures.map((label) => (
              <div key={label}>
                <strong>{label}</strong>
                <span>{en ? "Signature" : "التوقيع"}</span>
                <span>{en ? "Date" : "التاريخ"}　　/　　 /</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </article>
  );
}
