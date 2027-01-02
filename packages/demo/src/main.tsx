import { useCallback, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { MeshEditor } from '@thredit/react';
import {
  buildVertexWeldMap,
  extractEdges,
  type EditableMesh,
  type PrimitiveType,
  type SelectionState,
} from '@thredit/core';
import { HelpDialog } from './HelpDialog';
import { SurfaceDropdown } from './SurfaceDropdown';
import { TEXTS } from './uiTexts';

const SHAPES = ['box', 'sphere', 'cone', 'cylinder'] as const;

/** Левая колонка: «Фигура» + справка в верхнем ряду, под ними — «Поверхность» */
const leftColumnStyle: CSSProperties = {
  position: 'absolute',
  top: 12,
  left: 12,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 8,
  pointerEvents: 'none',
};

const topRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
};

const shapePickerStyle: CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  background: 'rgba(20, 20, 24, 0.8)',
  color: '#e8e8ec',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  pointerEvents: 'auto',
  userSelect: 'none',
};

/** Панель статистики — внизу окна, чтобы не перекрывать верхние контролы */
const overlayStyle: CSSProperties = {
  position: 'absolute',
  bottom: 12,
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

const selectStyle: CSSProperties = {
  padding: '4px 8px',
  borderRadius: 6,
  background: '#2a2a30',
  color: '#e8e8ec',
  border: '1px solid #44444c',
  fontSize: 13,
  fontFamily: 'inherit',
};

function App() {
  const [shape, setShape] = useState<PrimitiveType>('box');
  const [doubleSided, setDoubleSided] = useState(true);
  // Ползунок «Прозрачность, %»: 0 — непрозрачно, 100 — полностью прозрачно
  const [transparencyPercent, setTransparencyPercent] = useState(0);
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
        key={shape}
        initialGeometry={shape}
        onGeometryChange={handleGeometryChange}
        onSelectionChange={handleSelectionChange}
        theme="dark"
        doubleSided={doubleSided}
        surfaceOpacity={(100 - transparencyPercent) / 100}
      />
      <div style={leftColumnStyle}>
        <div style={topRowStyle}>
          <label style={shapePickerStyle}>
            {TEXTS.shapeLabel}:
            <select
              style={selectStyle}
              value={shape}
              onChange={(event) => setShape(event.target.value as PrimitiveType)}
            >
              {SHAPES.map((option) => (
                <option key={option} value={option}>
                  {TEXTS.shapes[option]}
                </option>
              ))}
            </select>
          </label>
          <HelpDialog />
        </div>
        <SurfaceDropdown
          doubleSided={doubleSided}
          transparencyPercent={transparencyPercent}
          onDoubleSidedChange={setDoubleSided}
          onTransparencyPercentChange={setTransparencyPercent}
        />
      </div>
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
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('[thredit demo] #root container not found');
}
createRoot(container).render(<App />);
