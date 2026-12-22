// validate.js
// Browser/Node ES module. Counts hierarchy nodes for cross-checking against
// the flatten module's facility output. No dependencies.

const FACILITY_PATTERN = /(hospital|health\s*(center|centre|post)|clinic)/i;

/**
 * Walk the cascade JSON and return detailed node counts plus a predicted
 * flatten count. All counts are exact — no truncation, no sampling.
 */
export function countNodes(root) {
  if (!root || typeof root !== 'object') {
    throw new Error('Root JSON must be an object');
  }
  
  const stats = {
    totalNodes: 0,
    byLevel: {},
    
    level5Total: 0,
    level5WithChildren: 0,
    level5NoChildren: 0,
    level5FacilityNoChildren: 0,
    level5PhcuNoChildren: 0,
    
    level6Total: 0,
    level6Facility: 0,
    
    level4Total: 0,
    level4NoChildren: 0,
    level4FacilityLike: 0,
    level4FacilityLikeList: [], // ← array of { oid, name, zone, region }
  };
  
  let zone = '';
  let region = '';
  
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    
    const prevZone = zone;
    const prevRegion = region;
    
    if (node.org === 'region') region = node.name || '';
    if (node.org === 'zone') zone = node.name || '';
    
    stats.totalNodes++;
    const lvl = node.level;
    if (lvl != null) stats.byLevel[lvl] = (stats.byLevel[lvl] || 0) + 1;
    
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    
    if (lvl === 5) {
      stats.level5Total++;
      if (hasChildren) {
        stats.level5WithChildren++;
      } else {
        stats.level5NoChildren++;
        if (node.org === 'facility') stats.level5FacilityNoChildren++;
        if (node.org === 'phcu') stats.level5PhcuNoChildren++;
      }
    } else if (lvl === 6) {
      stats.level6Total++;
      if (node.org === 'facility') stats.level6Facility++;
    } else if (lvl === 4) {
      stats.level4Total++;
      if (!hasChildren) {
        stats.level4NoChildren++;
        if (FACILITY_PATTERN.test(node.name || '')) {
          stats.level4FacilityLike++;
          stats.level4FacilityLikeList.push({
            oid: node.oid || '',
            name: node.name || '',
            zone: zone,
            region: region,
          });
        }
      }
    }
    
    if (hasChildren) {
      for (const child of node.children) walk(child);
    }
    
    zone = prevZone;
    region = prevRegion;
  };
  
  walk(root);
  
  stats.predictedFlattenByKind = {
    level5Facility: stats.level5FacilityNoChildren,
    level6Facility: stats.level6Facility,
    level4FacilityLike: stats.level4FacilityLike,
  };
  stats.predictedFlattenCount =
    stats.level5FacilityNoChildren +
    stats.level6Facility +
    stats.level4FacilityLike;
  
  return stats;
}

/**
 * Compare a JSON root against the flat rows produced by flattenToRows.
 */
export function reconcile(root, flatRows) {
  const stats = countNodes(root);
  const actual = flatRows.length;
  const predicted = stats.predictedFlattenCount;
  
  return {
    matches: actual === predicted,
    actualFlattenRows: actual,
    predictedFlattenRows: predicted,
    difference: actual - predicted,
    breakdown: {
      level5Facilities: stats.level5FacilityNoChildren,
      level6Facilities: stats.level6Facility,
      level4FacilityLike: stats.level4FacilityLike,
    },
    level4FacilityLikeList: stats.level4FacilityLikeList,
    notes: [
      stats.level5PhcuNoChildren > 0 ?
      `⚠ ${stats.level5PhcuNoChildren} level-5 PHCU(s) with no children — ` +
      `flatten skips them (org='phcu'), but they inflate level5NoChildren.` :
      null,
    ].filter(Boolean),
  };
}

/** Convenience: parse a File/Blob and return the counts. */
export async function countFile(file) {
  const text = await file.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON in ${file.name}: ${e.message}`);
  }
  return countNodes(parsed);
}