import { IcepakProject } from '../types/icepak';

export interface OutOfCabinetIssue {
  id: string;
  name: string;
  kind: 'object' | 'monitor';
  reasons: string[];
}

const EPS = 1e-6;

export function findOutOfCabinetItems(project: IcepakProject): OutOfCabinetIssue[] {
  const cab = project.cabinet;
  const issues: OutOfCabinetIssue[] = [];

  for (const obj of project.objects) {
    const reasons: string[] = [];
    if (obj.x < cab.xMin - EPS) reasons.push(`X min (${obj.x.toFixed(1)} < ${cab.xMin})`);
    if (obj.x + obj.dx > cab.xMax + EPS)
      reasons.push(`X max (${(obj.x + obj.dx).toFixed(1)} > ${cab.xMax})`);
    if (obj.y < cab.yMin - EPS) reasons.push(`Y min (${obj.y.toFixed(1)} < ${cab.yMin})`);
    if (obj.y + obj.dy > cab.yMax + EPS)
      reasons.push(`Y max (${(obj.y + obj.dy).toFixed(1)} > ${cab.yMax})`);
    if (obj.z < cab.zMin - EPS) reasons.push(`Z min (${obj.z.toFixed(1)} < ${cab.zMin})`);
    if (obj.z + obj.dz > cab.zMax + EPS)
      reasons.push(`Z max (${(obj.z + obj.dz).toFixed(1)} > ${cab.zMax})`);

    if (reasons.length > 0) {
      issues.push({ id: obj.id, name: obj.name, kind: 'object', reasons });
    }
  }

  for (const mp of project.monitorPoints) {
    const reasons: string[] = [];
    if (mp.x < cab.xMin - EPS || mp.x > cab.xMax + EPS)
      reasons.push(`X (${mp.x.toFixed(1)} ngoài [${cab.xMin}, ${cab.xMax}])`);
    if (mp.y < cab.yMin - EPS || mp.y > cab.yMax + EPS)
      reasons.push(`Y (${mp.y.toFixed(1)} ngoài [${cab.yMin}, ${cab.yMax}])`);
    if (mp.z < cab.zMin - EPS || mp.z > cab.zMax + EPS)
      reasons.push(`Z (${mp.z.toFixed(1)} ngoài [${cab.zMin}, ${cab.zMax}])`);

    if (reasons.length > 0) {
      issues.push({ id: mp.id, name: mp.name, kind: 'monitor', reasons });
    }
  }

  return issues;
}
