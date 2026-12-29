import { useCallback, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { MeshEditor } from '@thredit/react';
import { buildVertexWeldMap, extractEdges, type EditableMesh, type SelectionState } from '@thredit/core';
import { TEXTS } from './uiTexts';

const overlayStyle: CSSProperties = {
  position: 'absolute',
  top: 12,
  left: 12,
  padding: '10px 14px',
  borderRadius: 8,
  background: 'rgba(20, 20, 24, 0.8)',
  color: '#e8e8ec',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  lineHeight: 1.6,
  pointerEvents: 'none',
  userSelect: 'none',
};

function App() {
  const [facesCount, setFacesCount] = useState(0);
  const [edgesCount, setEdgesCount] = useState(0);
  const [verticesCount, setVerticesCount] = useState(0);
  const [selected, setSelected] = useState<SelectionState | null>(null);

  const handleGeometryChange = useCallback((mesh: EditableMesh) => {
    setFacesCount(mesh.positions.length / 9);
    const weld = buildVertexWeldMap(mesh.positions);
    const table = extractEdges(mesh, weld);
    setEdgesCount(table.edges.size);
    setVerticesCount(weld.logicalCount);
  }, []);

  const handleSelectionChange = useCallback((selection: SelectionState) => {
    setSelected(selection);
  }, []);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <MeshEditor
        initialGeometry="box"
        onGeometryChange={handleGeometryChange}
        onSelectionChange={handleSelectionChange}
        theme="dark"
      />
      <div style={overlayStyle}>
        <div>{TEXTS.title}</div>
        <div>
          {TEXTS.facesCount}: {facesCount} · {TEXTS.edgesCount}: {edgesCount} ·{' '}
          {TEXTS.verticesCount}: {verticesCount}
        </div>
        <div>
          {TEXTS.selectedFaces}: {selected?.selectedFaces.size ?? 0} · {TEXTS.selectedEdges}:{' '}
          {selected?.selectedEdges.size ?? 0} · {TEXTS.selectedVertices}:{' '}
          {selected?.selectedVertices.size ?? 0}
        </div>
        <div>{TEXTS.hint}</div>
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('[thredit demo] #root container not found');
}
createRoot(container).render(<App />);
