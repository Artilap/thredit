/**
 * Каскад dissolve в стиле Blender (use_verts=true — поведение по умолчанию
 * «Dissolve Edges» в режиме рёбер): после растворения рёбер их вершины-концы
 * тоже растворяются. Веер треугольников вокруг вершины сливается в один
 * многоугольник и ретриангулируется, вершина удаляется вместе со всеми
 * своими рёбрами. На квад-сети Blender это убирает растворённое ребро вместе
 * с примыкающими; на треугольной сетке thredit даёт тот же эффект: фигура
 * заметно меняется, а не только флипается диагональ.
 *
 * Растворение вершины не требует новой механики: растворить вершину =
 * растворить все её инцидентные рёбра. Существующая машина регионов
 * (buildDissolveRegions) объединит весь веер вершины в один регион,
 * граничный контур региона — link вершины, ретриангуляция удалит вершину.
 */
import type { EdgeTable } from './edges';
import { isDegenerateFlap } from './dissolve';

export interface DissolveEdgesOptions {
  /**
   * Каскад вершин (Blender use_verts): вершины-концы растворённых
   * внутренних рёбер растворяются тоже. По умолчанию true.
   * false — растворение только выбранных рёбер (флип диагонали).
   */
  useVerts?: boolean;
}

/**
 * Расширяет множество растворяемых рёбер рёбрами каскадных вершин.
 *
 * Вершина-конец растворяемого ребра каскадируется, только если ВСЕ её
 * инцидентные рёбра манifold (ровно 2 грани): иначе частичное растворение
 * веера оставило бы дыру или вершину на границе региона. Вершины на
 * границе меша и у non-manifold рёбер не растворяются — само ребро
 * растворяется как раньше. Рёбра-«флаги» (зеркальные грани) каскада
 * не порождают: их грани отбрасываются целиком (см. isDegenerateFlap).
 */
export function buildCascadeEdgeKeys(
  edgeKeys: ReadonlySet<string>,
  table: EdgeTable,
): Set<string> {
  const effective = new Set<string>(edgeKeys);
  for (const key of edgeKeys) {
    const edge = table.edges.get(key);
    if (!edge || edge.faces.length !== 2) continue;
    if (isDegenerateFlap(edge.faces[0].faceIndex, edge.faces[1].faceIndex, table)) continue;
    for (const v of [edge.a, edge.b]) {
      const incident = table.vertexEdges.get(v);
      if (!incident) continue;
      if (!incident.every((k) => table.edges.get(k)?.faces.length === 2)) continue;
      for (const k of incident) effective.add(k);
    }
  }
  return effective;
}
