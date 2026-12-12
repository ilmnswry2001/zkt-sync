import source from "./iraqi-wage-reference.txt?raw";

const departments: Record<string, string> = {
  N: "شعبة الادارة الشمالية", L: "LOGISTICS Department", l: "Logistics Department",
  H: "HR & IT Department", S: "Security Section", M: "Mechanical Department - Operation",
  R: "LIFTING Department", C: "MATERIAL CON. & STORE Dep.", E: "HSE Department",
  F: "Scafollding Section", P: "PLANNING Department", I: "E&I Department", Q: "QA/QC Department",
  V: "CIVIL Department", D: "Material department", B: "Pipeline Department",
};
const basraConstructionDaily: Record<string, number> = {
  skilled: 50_000, semi: 35_000, guard: 20_000, labor: 25_000, office: 30_000, engineer: 80_000,
};
export const iraqiWageSource = {
  title: "معدل أجور العاملين حسب المحافظة — البصرة، تشرين الأول 2026",
  url: "https://www.cosit.gov.iq/documents/buildings/Employees%20wages/2026/%D8%A7%D8%B3%D8%B9%D8%A7%D8%B1%20%D8%A7%D9%84%D9%85%D9%88%D8%A7%D8%AF%20%D8%A7%D9%84%D8%A7%D9%86%D8%B4%D8%A7%D8%A6%D9%8A%D8%A9%20%D9%84%D8%B4%D9%87%D8%B1%20%D8%AA%D8%B4%D8%B1%D9%8A%D9%86%20%20%D8%A7%D9%84%D8%A7%D9%88%D9%84.pdf#page=4",
};
export const iraqiWageProposals = source.trim().split(/\r?\n/).map(line => {
  const [row, title, department, category] = line.split("|");
  const daily = basraConstructionDaily[category] ?? null;
  return { row: Number(row), title, department: departments[department], daily };
});
