export function employeeNumbers(input:string){
 return [...new Set(input.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).split(/[\s,،;؛]+/u).filter(Boolean))];
}
export function reconcileRoster(lines:{cid?:string;specialty:string;actual:number|null}[],inputs:Record<string,string>){
 const seen=new Set<string>(),people:{cid:string;number:string}[]=[],errors:string[]=[];
 for(const line of lines){
   const cid=line.cid;
   if(!cid || line.actual==null){errors.push(line.specialty+" · هوية أو عدد ناقص");continue}
   const distinct=employeeNumbers(inputs[cid]??"");
   if(distinct.length!==line.actual) errors.push(line.specialty+" · "+distinct.length+" من "+line.actual);
   for(const number of distinct){
     if(seen.has(number)) errors.push("تكرار بين التخصصات · "+number);
     seen.add(number);
     people.push({cid,number});
   }
 }
 return {people,errors,count:seen.size};
}
