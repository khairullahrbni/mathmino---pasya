import React, { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useThree } from '@react-three/fiber';
import type { RootState } from '@react-three/fiber';
import type { DominoSymbol, MoveOption, PlacedTile, Player } from '../../types';
import { DominoChain } from '../DominoChain';
import { BoardScene } from './BoardScene';

type SceneQuality = 'checking' | 'high' | 'low' | 'fallback';

interface SceneCanvasProps {
  players: Player[];
  currentPlayerIndex: number;
  chain: PlacedTile[];
  drawPileCount: number;
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  selectedMoves: MoveOption[];
  onSelectChainEnd: (end: 'left' | 'right') => void;
}

interface SceneBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  onError: () => void;
}

interface SceneBoundaryState {
  failed: boolean;
}

class SceneBoundary extends Component<SceneBoundaryProps, SceneBoundaryState> {
  state: SceneBoundaryState = { failed: false };

  static getDerivedStateFromError(): SceneBoundaryState {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function detectSceneQuality(): Exclude<SceneQuality, 'checking'> {
  try {
    const probe = document.createElement('canvas');
    const context = probe.getContext('webgl2') ?? probe.getContext('webgl');

    if (!context) return 'fallback';

    const device = navigator as Navigator & { deviceMemory?: number };
    const lowCoreCount = (navigator.hardwareConcurrency || 8) <= 2;
    const lowMemory = device.deviceMemory !== undefined && device.deviceMemory <= 2;
    return lowCoreCount || lowMemory ? 'low' : 'high';
  } catch {
    return 'fallback';
  }
}

function SceneParallax({ disabled }: { disabled: boolean }) {
  const pointerTarget = useRef({ x: 0, y: 0 });
  const gyroTarget = useRef({ x: 0, y: 0 });
  const cameraInitialized = useRef(false);
  const { size } = useThree();

  useEffect(() => {
    if (disabled) return;
    const handlePointerMove = (event: PointerEvent) => {
      pointerTarget.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointerTarget.current.y = 1 - (event.clientY / window.innerHeight) * 2;
    };
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma === null || event.beta === null) return;
      gyroTarget.current.x = Math.max(-1, Math.min(1, event.gamma / 35));
      gyroTarget.current.y = Math.max(-1, Math.min(1, (event.beta - 35) / 45));
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('deviceorientation', handleOrientation, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [disabled]);

  useFrame(({ camera }) => {
    const aspect = size.width / Math.max(size.height, 1);
    const boardDepth = aspect < 0.75 ? 12.5 : 8.2;
    const distance = boardDepth / (2 * Math.tan((42 * Math.PI) / 360) * 0.84);
    const baseHeight = distance * 0.91;
    const baseDepth = distance * 0.42;
    if (!cameraInitialized.current) {
      camera.position.set(0, baseHeight, baseDepth);
      cameraInitialized.current = true;
    }
    if (disabled) {
      camera.lookAt(0, 0, 0);
      return;
    }
    const horizontalTarget = pointerTarget.current.x * 0.28 + gyroTarget.current.x * 0.2;
    const verticalTarget = baseHeight + pointerTarget.current.y * 0.12 + gyroTarget.current.y * 0.12;
    const depthTarget = baseDepth + Math.abs(pointerTarget.current.y) * 0.08;
    camera.position.x += (horizontalTarget - camera.position.x) * 0.035;
    camera.position.y += (verticalTarget - camera.position.y) * 0.035;
    camera.position.z += (depthTarget - camera.position.z) * 0.035;
    camera.lookAt(0, 0, 0);
  });

  return null;
}

function FeltFallback(props: SceneCanvasProps) {
  const visibleStack = Math.min(props.drawPileCount, 7);

  return (
    <>
      <div className="scene-fallback" aria-hidden="true">
        <div className="scene-fallback-stack" style={{ height: `${Math.max(12, visibleStack * 8 + 8)}px` }}>
          {Array.from({ length: visibleStack }, (_, index) => (
            <span key={index} style={{ bottom: `${index * 8}px` }} />
          ))}
        </div>
      </div>
      <div className="scene-fallback-content">
        <DominoChain
          chain={props.chain}
          leftEndSymbol={props.leftEndSymbol}
          rightEndSymbol={props.rightEndSymbol}
          selectedTile={null}
          selectedMoves={props.selectedMoves}
          onSelectEnd={props.onSelectChainEnd}
        />
      </div>
    </>
  );
}

export function SceneCanvas(props: SceneCanvasProps) {
  const [quality, setQuality] = useState<SceneQuality>('checking');
  const [ready, setReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const leftTargetElement = useRef<HTMLButtonElement>(null);
  const rightTargetElement = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setQuality(detectSceneQuality());
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(media.matches);
    media.addEventListener('change', updatePreference);
    return () => media.removeEventListener('change', updatePreference);
  }, []);

  const handleCreated = useCallback(({ gl }: RootState) => {
    setReady(true);
    gl.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      setContextLost(true);
    });
  }, []);

  const useCanvas = quality === 'high' && !contextLost && !sceneFailed;
  const showFallback = quality === 'low' || quality === 'fallback' || contextLost || sceneFailed;
  const canAttachLeft = props.selectedMoves.some(move => move.end === 'left');
  const canAttachRight = props.selectedMoves.some(move => move.end === 'right');

  return (
    <div className="scene-canvas-layer">
      {!useCanvas && showFallback && <FeltFallback {...props} />}
      {useCanvas && (
        <>
          <button
            ref={leftTargetElement}
            type="button"
            data-chain-end="left"
            aria-label="Pasang di ujung kiri"
            disabled={!canAttachLeft}
            className="scene-end-hit"
            onClick={() => props.onSelectChainEnd('left')}
          />
          <button
            ref={rightTargetElement}
            type="button"
            data-chain-end="right"
            aria-label="Pasang di ujung kanan"
            disabled={!canAttachRight}
            className="scene-end-hit"
            onClick={() => props.onSelectChainEnd('right')}
          />
        </>
      )}
      {useCanvas && (
        <SceneBoundary fallback={<FeltFallback {...props} />} onError={() => setSceneFailed(true)}>
          <Canvas
            aria-hidden="true"
            frameloop={reducedMotion ? 'demand' : 'always'}
            camera={{ position: [0, 7, 9], fov: 42, near: 0.1, far: 80 }}
            dpr={[1, 2]}
            shadows
            gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
            onCreated={handleCreated}
          >
            <Suspense fallback={null}>
              <BoardScene
                {...props}
                leftTargetElement={leftTargetElement}
                rightTargetElement={rightTargetElement}
                reducedMotion={reducedMotion}
              />
              <SceneParallax disabled={reducedMotion} />
            </Suspense>
          </Canvas>
        </SceneBoundary>
      )}
      {quality === 'checking' || (useCanvas && !ready) ? (
        <div className="scene-shuffle-loader" role="status" aria-label="Memuat meja">
          <span />
          <span />
          <span />
        </div>
      ) : null}
    </div>
  );
}
