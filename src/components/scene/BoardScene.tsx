import React, { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { ContactShadows, RoundedBox } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import {
  DataTexture,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Object3D,
  RGBAFormat,
  RepeatWrapping,
  Shape,
  Vector3,
} from 'three';
import type { DominoSymbol, MoveOption, PlacedTile, Player, TileData } from '../../types';
import { ModelAsset } from './ModelAsset';
import { FloatingGeometry3D } from './FloatingGeometry3D';

const SYMBOL_TINTS: Record<DominoSymbol, string> = {
  '▲': '#3B82F6',
  '●': '#06B6D4',
  '■': '#6366F1',
  '★': '#FACC15',
  '◆': '#F472B6',
  '♥': '#FB7185',
  '✚': '#34D399',
};

interface BoardSceneProps {
  players: Player[];
  currentPlayerIndex: number;
  chain: PlacedTile[];
  drawPileCount: number;
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  selectedMoves: MoveOption[];
  onSelectChainEnd: (end: 'left' | 'right') => void;
  leftTargetElement: RefObject<HTMLButtonElement | null>;
  rightTargetElement: RefObject<HTMLButtonElement | null>;
  reducedMotion: boolean;
}

interface BoardDimensions {
  width: number;
  depth: number;
  top: number;
}

function getBoardDimensions(aspect: number): BoardDimensions {
  const depth = aspect < 0.75 ? 12.5 : 8.2;
  return { width: Math.max(5.2, Math.min(14, depth * aspect * 0.92)), depth, top: 0.23 };
}

function makeSymbolShape(symbol: DominoSymbol) {
  const shape = new Shape();

  if (symbol === '▲') {
    shape.moveTo(0, 0.43);
    shape.quadraticCurveTo(0.05, 0.45, 0.09, 0.36);
    shape.lineTo(0.39, -0.28);
    shape.quadraticCurveTo(0.44, -0.4, 0.3, -0.4);
    shape.lineTo(-0.3, -0.4);
    shape.quadraticCurveTo(-0.44, -0.4, -0.39, -0.28);
    shape.lineTo(-0.09, 0.36);
    shape.quadraticCurveTo(-0.05, 0.45, 0, 0.43);
  } else if (symbol === '●') {
    shape.absarc(0, 0, 0.4, 0, Math.PI * 2, false);
  } else if (symbol === '■') {
    shape.moveTo(-0.29, -0.4);
    shape.lineTo(0.29, -0.4);
    shape.quadraticCurveTo(0.4, -0.4, 0.4, -0.29);
    shape.lineTo(0.4, 0.29);
    shape.quadraticCurveTo(0.4, 0.4, 0.29, 0.4);
    shape.lineTo(-0.29, 0.4);
    shape.quadraticCurveTo(-0.4, 0.4, -0.4, 0.29);
    shape.lineTo(-0.4, -0.29);
    shape.quadraticCurveTo(-0.4, -0.4, -0.29, -0.4);
  } else if (symbol === '★') {
    for (let point = 0; point < 10; point++) {
      const angle = Math.PI / 2 + point * Math.PI / 5;
      const radius = point % 2 === 0 ? 0.43 : 0.19;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (point === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
  } else if (symbol === '◆') {
    shape.moveTo(0, 0.43);
    shape.quadraticCurveTo(0.06, 0.43, 0.12, 0.37);
    shape.lineTo(0.37, 0.12);
    shape.quadraticCurveTo(0.43, 0.06, 0.43, 0);
    shape.quadraticCurveTo(0.43, -0.06, 0.37, -0.12);
    shape.lineTo(0.12, -0.37);
    shape.quadraticCurveTo(0.06, -0.43, 0, -0.43);
    shape.quadraticCurveTo(-0.06, -0.43, -0.12, -0.37);
    shape.lineTo(-0.37, -0.12);
    shape.quadraticCurveTo(-0.43, -0.06, -0.43, 0);
    shape.quadraticCurveTo(-0.43, 0.06, -0.37, 0.12);
    shape.lineTo(-0.12, 0.37);
    shape.quadraticCurveTo(-0.06, 0.43, 0, 0.43);
  } else if (symbol === '♥') {
    shape.moveTo(0, -0.4);
    shape.bezierCurveTo(-0.12, -0.28, -0.43, -0.05, -0.43, 0.17);
    shape.bezierCurveTo(-0.43, 0.49, -0.06, 0.5, 0, 0.25);
    shape.bezierCurveTo(0.06, 0.5, 0.43, 0.49, 0.43, 0.17);
    shape.bezierCurveTo(0.43, -0.05, 0.12, -0.28, 0, -0.4);
  } else {
    shape.moveTo(-0.15, -0.42);
    shape.lineTo(0.15, -0.42);
    shape.quadraticCurveTo(0.2, -0.42, 0.2, -0.36);
    shape.lineTo(0.2, -0.2);
    shape.lineTo(0.36, -0.2);
    shape.quadraticCurveTo(0.42, -0.2, 0.42, -0.14);
    shape.lineTo(0.42, 0.14);
    shape.quadraticCurveTo(0.42, 0.2, 0.36, 0.2);
    shape.lineTo(0.2, 0.2);
    shape.lineTo(0.2, 0.36);
    shape.quadraticCurveTo(0.2, 0.42, 0.15, 0.42);
    shape.lineTo(-0.15, 0.42);
    shape.quadraticCurveTo(-0.2, 0.42, -0.2, 0.36);
    shape.lineTo(-0.2, 0.2);
    shape.lineTo(-0.36, 0.2);
    shape.quadraticCurveTo(-0.42, 0.2, -0.42, 0.14);
    shape.lineTo(-0.42, -0.14);
    shape.quadraticCurveTo(-0.42, -0.2, -0.36, -0.2);
    shape.lineTo(-0.2, -0.2);
    shape.lineTo(-0.2, -0.36);
    shape.quadraticCurveTo(-0.2, -0.42, -0.15, -0.42);
  }

  return shape;
}

function SymbolStamp({ symbol, position, scale = 1 }: { symbol: DominoSymbol; position: [number, number, number]; scale?: number }) {
  const geometry = useMemo(
    () => new ExtrudeGeometry(makeSymbolShape(symbol), {
      depth: 0.035,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.018,
      bevelThickness: 0.015,
      curveSegments: 12,
    }),
    [symbol]
  );

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} position={position} rotation={[-Math.PI / 2, 0, 0]} scale={scale} castShadow>
      <meshStandardMaterial color={SYMBOL_TINTS[symbol]} roughness={0.7} metalness={0} />
    </mesh>
  );
}

function ProceduralDomino({ tile, faceDown = false }: {
  tile?: TileData;
  faceDown?: boolean;
}) {
  const firstSymbol = tile?.leftSymbol ?? null;
  const secondSymbol = tile?.rightSymbol ?? null;

  return (
    <group>
      <RoundedBox args={[1.12, 0.2, 0.72]} radius={0.105} smoothness={4} castShadow receiveShadow>
        <meshStandardMaterial color={faceDown ? '#1E3A8A' : '#FFFEFB'} roughness={0.62} metalness={0} />
      </RoundedBox>
      {faceDown ? (
        <RoundedBox args={[0.63, 0.018, 0.38]} radius={0.055} smoothness={3} position={[0, 0.108, 0]}>
          <meshStandardMaterial color="#2563EB" roughness={0.72} />
        </RoundedBox>
      ) : (
        <>
          <RoundedBox args={[0.035, 0.035, 0.62]} radius={0.015} smoothness={3} position={[0, 0.108, 0]}>
            <meshStandardMaterial color="#AABBD0" roughness={0.56} />
          </RoundedBox>
          {firstSymbol && <SymbolStamp symbol={firstSymbol} position={[-0.28, 0.112, 0]} />}
          {secondSymbol && <SymbolStamp symbol={secondSymbol} position={[0.28, 0.112, 0]} />}
        </>
      )}
    </group>
  );
}

function ProceduralTable({ width, depth }: Pick<BoardDimensions, 'width' | 'depth'>) {
  const noiseTexture = useMemo(() => {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    let noiseSeed = 1907;
    for (let pixel = 0; pixel < size * size; pixel++) {
      noiseSeed = (noiseSeed * 16807) % 2147483647;
      const value = 116 + (noiseSeed % 21);
      const offset = pixel * 4;
      pixels[offset] = value;
      pixels[offset + 1] = value;
      pixels[offset + 2] = value;
      pixels[offset + 3] = 255;
    }
    const texture = new DataTexture(pixels, size, size, RGBAFormat);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(width * 3, depth * 3);
    texture.needsUpdate = true;
    return texture;
  }, [depth, width]);

  useEffect(() => () => noiseTexture.dispose(), [noiseTexture]);

  return (
    <group>
      <RoundedBox args={[width, 0.56, depth]} radius={0.42} smoothness={5} position={[0, -0.12, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#1E3A8A" roughness={0.92} metalness={0} />
      </RoundedBox>
      <RoundedBox args={[width - 0.3, 0.2, depth - 0.3]} radius={0.34} smoothness={5} position={[0, 0.22, 0]} receiveShadow>
        <meshStandardMaterial
          color="#6F9FC8"
          map={noiseTexture}
          bumpMap={noiseTexture}
          bumpScale={0.014}
          roughness={0.96}
          metalness={0}
        />
      </RoundedBox>
      <mesh position={[0, 0.325, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width - 0.75, depth - 0.75]} />
        <meshBasicMaterial color="#78A8CE" transparent opacity={0.14} />
      </mesh>
    </group>
  );
}

interface ChainPoint {
  x: number;
  z: number;
  direction: number;
  rotation: number;
}

function getChainLayout(count: number, aspect: number, dimensions: BoardDimensions) {
  const columns = Math.max(3, Math.min(9, Math.floor(dimensions.width / 1.42)));
  const rows = Math.max(1, Math.ceil(count / columns));
  const tileSpacing = 1.24;
  const rowSpacing = 1.22;
  const chainWidth = Math.max(1.25, (columns - 1) * tileSpacing + 1.25);
  const chainDepth = Math.max(1.25, (rows - 1) * rowSpacing + 1.25);
  const scale = Math.min(1, dimensions.width * 0.68 / chainWidth, dimensions.depth * 0.7 / chainDepth);
  const points: ChainPoint[] = [];

  for (let index = 0; index < count; index++) {
    const row = Math.floor(index / columns);
    const columnInRow = index % columns;
    const rowLength = Math.min(columns, count - row * columns);
    const direction = row % 2 === 0 ? 1 : -1;
    const column = direction === 1 ? columnInRow : rowLength - 1 - columnInRow;
    points.push({
      x: (column - (rowLength - 1) / 2) * tileSpacing,
      z: (row - (rows - 1) / 2) * rowSpacing,
      direction,
      rotation: direction === 1 ? 0 : Math.PI,
    });
  }

  const first = points[0] ?? { x: 0, z: 0, direction: 1, rotation: 0 };
  const last = points[points.length - 1] ?? first;
  return {
    points,
    scale,
    columns,
    rows,
    leftEnd: [first.x - 0.78, 0.78, first.z] as [number, number, number],
    rightEnd: [last.x + last.direction * 0.78, 0.78, last.z] as [number, number, number],
  };
}

function TileLandingDust({ position }: { position: [number, number, number] }) {
  const mesh = useRef<InstancedMesh>(null);
  const helper = useMemo(() => new Object3D(), []);
  const startTime = useRef(performance.now());
  const angles = useMemo(() => Array.from({ length: 10 }, (_, index) => (index / 10) * Math.PI * 2), []);

  useFrame(() => {
    if (!mesh.current) return;
    const progress = Math.min((performance.now() - startTime.current) / 460, 1);
    if (progress >= 1) {
      mesh.current.visible = false;
      return;
    }
    mesh.current.visible = true;
    angles.forEach((angle, index) => {
      const spread = progress * (0.24 + (index % 3) * 0.07);
      helper.position.set(Math.cos(angle) * spread, 0.025 + Math.sin(progress * Math.PI) * 0.1, Math.sin(angle) * spread);
      helper.scale.setScalar(0.035 * (1 - progress));
      helper.updateMatrix();
      mesh.current?.setMatrixAt(index, helper.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, angles.length]} position={position} frustumCulled={false}>
      <sphereGeometry args={[1, 5, 4]} />
      <meshBasicMaterial color="#FACC15" transparent opacity={0.85} />
    </instancedMesh>
  );
}

function ChainTile({ placed, point, isNewest, reducedMotion }: {
  placed: PlacedTile;
  point: ChainPoint;
  isNewest: boolean;
  reducedMotion: boolean;
}) {
  const tileGroup = useRef<Group>(null);
  const startedAt = useRef(performance.now());
  const priorPoint = useRef({ x: point.x, z: point.z });
  const positionMotion = useRef({
    fromX: point.x,
    fromZ: point.z,
    toX: point.x,
    toZ: point.z,
    startedAt: performance.now(),
  });

  if (priorPoint.current.x !== point.x || priorPoint.current.z !== point.z) {
    positionMotion.current = {
      fromX: tileGroup.current?.position.x ?? priorPoint.current.x,
      fromZ: tileGroup.current?.position.z ?? priorPoint.current.z,
      toX: point.x,
      toZ: point.z,
      startedAt: performance.now(),
    };
    priorPoint.current = { x: point.x, z: point.z };
  }

  useFrame(() => {
    if (reducedMotion || !tileGroup.current) return;
    const now = performance.now();
    const shiftProgress = Math.min((now - positionMotion.current.startedAt) / 320, 1);
    const shiftEased = 1 - (1 - shiftProgress) ** 3;
    tileGroup.current.position.x = positionMotion.current.fromX + (positionMotion.current.toX - positionMotion.current.fromX) * shiftEased;
    tileGroup.current.position.z = positionMotion.current.fromZ + (positionMotion.current.toZ - positionMotion.current.fromZ) * shiftEased;

    if (isNewest) {
      const landingProgress = Math.min((now - startedAt.current) / 430, 1);
      const landingEased = 1 - (1 - landingProgress) ** 3;
      tileGroup.current.position.y = 0.43 + (1 - landingEased) * 0.82 + Math.sin(landingProgress * Math.PI) * 0.1;
    } else {
      tileGroup.current.position.y = 0.43;
    }
  });

  return (
    <group
      ref={tileGroup}
      position={[point.x, 0.43, point.z]}
      rotation={[0, point.rotation + (placed.isDouble ? Math.PI / 2 : 0) + (placed.isFlipped ? Math.PI : 0), 0]}
    >
      <ModelAsset
        name="domino"
        fallback={<ProceduralDomino tile={placed.tile} />}
      />
      {isNewest && !reducedMotion && <TileLandingDust position={[0, 0.1, 0]} />}
    </group>
  );
}

function EndMarker({
  position,
  symbol,
  active,
  direction,
  reducedMotion,
  onSelect,
}: {
  position: [number, number, number];
  symbol: DominoSymbol;
  active: boolean;
  direction: number;
  reducedMotion: boolean;
  onSelect: () => void;
}) {
  const marker = useRef<Group>(null);
  const tint = SYMBOL_TINTS[symbol];

  useFrame(({ clock }) => {
    if (!marker.current) return;
    if (reducedMotion) {
      marker.current.scale.set(1, 1, 1);
      return;
    }
    const pulse = 1 + Math.sin(clock.elapsedTime * (active ? 5.5 : 2.1)) * (active ? 0.12 : 0.045);
    marker.current.scale.set(pulse, 1, pulse);
  });

  return (
    <group
      ref={marker}
      position={position}
      onPointerDown={event => {
        event.stopPropagation();
        if (active) onSelect();
      }}
      onPointerOver={event => {
        if (active) event.stopPropagation();
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.38, active ? 0.075 : 0.04, 8, 32]} />
        <meshStandardMaterial
          color={tint}
          emissive={tint}
          emissiveIntensity={active ? 1.9 : 0.08}
          roughness={0.35}
          metalness={0}
        />
      </mesh>
      <SymbolStamp symbol={symbol} position={[0, 0.035, 0]} scale={0.55} />
      <mesh position={[direction * 0.54, 0.04, 0]} rotation={[Math.PI / 2, 0, direction * Math.PI / 2]}>
        <coneGeometry args={[0.13, 0.3, 3]} />
        <meshStandardMaterial color={tint} emissive={tint} emissiveIntensity={active ? 1.6 : 0.04} />
      </mesh>
      <mesh position={[0, -0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.44, 24]} />
        <meshBasicMaterial color={tint} transparent opacity={active ? 0.12 : 0.035} depthWrite={false} />
      </mesh>
    </group>
  );
}

function DrawStack({ count, position, reducedMotion }: { count: number; position: [number, number, number]; reducedMotion: boolean }) {
  const safeCount = Math.min(Math.max(count, 0), 28);
  const topTile = useRef<Group>(null);
  const previousCount = useRef(safeCount);
  const liftStartedAt = useRef(0);
  const tileThickness = 0.062;
  const baseY = 0.34 + Math.max(0, safeCount - 1) * tileThickness;

  useEffect(() => {
    if (safeCount < previousCount.current) liftStartedAt.current = performance.now();
    previousCount.current = safeCount;
  }, [safeCount]);

  useFrame(() => {
    if (reducedMotion || !topTile.current || liftStartedAt.current === 0) return;
    const elapsed = performance.now() - liftStartedAt.current;
    const progress = Math.min(elapsed / 520, 1);
    const lift = Math.sin(progress * Math.PI) * 0.42;
    topTile.current.position.y = baseY + lift;
    if (progress === 1) liftStartedAt.current = 0;
  });

  return (
    <group position={position}>
      {Array.from({ length: safeCount }, (_, index) => {
        const isTop = index === safeCount - 1;
        const offsetX = ((index * 7) % 5 - 2) * 0.022;
        const offsetZ = ((index * 11) % 5 - 2) * 0.02;
        const rotation = ((index * 13) % 7 - 3) * 0.009;
        const tile = (
          <group
            key={index}
            ref={isTop ? topTile : undefined}
            position={[offsetX, 0.34 + index * tileThickness, offsetZ]}
            rotation={[0, rotation, 0]}
          >
            <ModelAsset name="domino" fallback={<ProceduralDomino faceDown />} />
          </group>
        );
        return tile;
      })}
    </group>
  );
}

function ProceduralPlayerPawn({ player, index, active }: { player: Player; index: number; active: boolean }) {
  const colors = ['#FACC15', '#22D3EE', '#F472B6', '#34D399'];
  const color = colors[index % colors.length];
  const variant = index % 4;

  return (
    <group>
      <RoundedBox args={[0.54, 0.14, 0.54]} radius={0.12} smoothness={4} position={[0, 0.08, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.54} metalness={0.02} />
      </RoundedBox>
      {variant === 0 && (
        <>
          <mesh position={[0, 0.55, 0]} castShadow>
            <sphereGeometry args={[0.24, 16, 12]} />
            <meshStandardMaterial color="#DBEAFE" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0.31, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.23, 0.35, 12]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
        </>
      )}
      {variant === 1 && (
        <mesh position={[0, 0.38, 0]} castShadow>
          <dodecahedronGeometry args={[0.29, 0]} />
          <meshStandardMaterial color={color} roughness={0.62} />
        </mesh>
      )}
      {variant === 2 && (
        <mesh position={[0, 0.39, 0]} castShadow>
          <coneGeometry args={[0.28, 0.56, 5]} />
          <meshStandardMaterial color={color} roughness={0.56} />
        </mesh>
      )}
      {variant === 3 && (
        <mesh position={[0, 0.38, 0]} rotation={[0.2, 0, 0.78]} castShadow>
          <octahedronGeometry args={[0.33, 0]} />
          <meshStandardMaterial color={color} roughness={0.55} />
        </mesh>
      )}
      <mesh position={[0, active ? 0.79 : 0.67, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[active ? 0.32 : 0.29, active ? 0.035 : 0.018, 6, 24]} />
        <meshBasicMaterial color={active ? '#FACC15' : '#DBEAFE'} transparent opacity={active ? 0.9 : 0.35} />
      </mesh>
    </group>
  );
}

function PlayerPawns({ players, currentPlayerIndex, width, depth }: {
  players: Player[];
  currentPlayerIndex: number;
  width: number;
  depth: number;
}) {
  return (
    <group>
      {players.map((player, index) => {
        const spacing = players.length > 1 ? (index / (players.length - 1) - 0.5) * width * 0.62 : 0;
        const position: [number, number, number] = [spacing, 0.36, depth * 0.41];
        return (
          <group key={player.id} position={position}>
            <ModelAsset name="token" scale={0.72} fallback={<ProceduralPlayerPawn player={player} index={index} active={index === currentPlayerIndex} />} />
          </group>
        );
      })}
    </group>
  );
}

function ProjectedEndTargets({
  leftPosition,
  rightPosition,
  leftTargetElement,
  rightTargetElement,
}: {
  leftPosition: [number, number, number];
  rightPosition: [number, number, number];
  leftTargetElement: RefObject<HTMLButtonElement | null>;
  rightTargetElement: RefObject<HTMLButtonElement | null>;
}) {
  const { camera, gl } = useThree();
  const leftVector = useMemo(() => new Vector3(), []);
  const rightVector = useMemo(() => new Vector3(), []);

  useFrame(() => {
    const rect = gl.domElement.getBoundingClientRect();
    [
      [leftVector, leftPosition, leftTargetElement.current],
      [rightVector, rightPosition, rightTargetElement.current],
    ].forEach(([vector, position, element]) => {
      if (!(vector instanceof Vector3) || !Array.isArray(position) || !(element instanceof HTMLButtonElement)) return;
      vector.set(position[0] as number, position[1] as number, position[2] as number).project(camera);
      element.style.left = `${rect.left + (vector.x * 0.5 + 0.5) * rect.width}px`;
      element.style.top = `${rect.top + (1 - (vector.y * 0.5 + 0.5)) * rect.height}px`;
    });
  });

  return null;
}

export function BoardScene({
  players,
  currentPlayerIndex,
  chain,
  drawPileCount,
  leftEndSymbol,
  rightEndSymbol,
  selectedMoves,
  onSelectChainEnd,
  leftTargetElement,
  rightTargetElement,
  reducedMotion,
}: BoardSceneProps) {
  const { size } = useThree();
  const aspect = size.width / Math.max(size.height, 1);
  const dimensions = useMemo(() => getBoardDimensions(aspect), [aspect]);
  const layout = useMemo(() => getChainLayout(chain.length, aspect, dimensions), [aspect, chain.length, dimensions]);
  const leftCanConnect = selectedMoves.some(move => move.end === 'left');
  const rightCanConnect = selectedMoves.some(move => move.end === 'right');
  const newestOrder = chain.reduce((latest, placed) => Math.max(latest, placed.order), -1);
  const tablePosition: [number, number, number] = [0, 0, 0];
  const drawPilePosition: [number, number, number] = [dimensions.width * 0.37, 0, dimensions.depth * 0.34];

  return (
    <>
      <color attach="background" args={['#D9E8F5']} />
      <ambientLight intensity={0.74} />
      <directionalLight position={[-4, 9, 5]} intensity={1.08} />
      <directionalLight position={[5, 6, -4]} intensity={0.4} color="#DBEAFE" />
      <mesh position={[0, -0.52, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#D8E7F5" roughness={1} metalness={0} />
      </mesh>
      <ModelAsset name="table" fallback={<ProceduralTable width={dimensions.width} depth={dimensions.depth} />} />
      <FloatingGeometry3D width={dimensions.width} depth={dimensions.depth} />
      <ContactShadows
        position={[0, -0.43, 0]}
        scale={Math.max(dimensions.width, dimensions.depth) * 1.35}
        blur={3}
        opacity={0.22}
        far={5}
        resolution={256}
      />
      <PlayerPawns players={players} currentPlayerIndex={currentPlayerIndex} width={dimensions.width} depth={dimensions.depth} />
      <group scale={layout.scale}>
        {chain.map((placed, index) => (
          <ChainTile
            key={`${placed.tile.id}-${index}`}
            placed={placed}
            point={layout.points[index]}
            isNewest={placed.order === newestOrder}
            reducedMotion={reducedMotion}
          />
        ))}
        <EndMarker
          position={layout.leftEnd}
          symbol={leftEndSymbol}
          active={leftCanConnect}
          direction={1}
          reducedMotion={reducedMotion}
          onSelect={() => onSelectChainEnd('left')}
        />
        <EndMarker
          position={layout.rightEnd}
          symbol={rightEndSymbol}
          active={rightCanConnect}
          direction={-1}
          reducedMotion={reducedMotion}
          onSelect={() => onSelectChainEnd('right')}
        />
      </group>
      <ProjectedEndTargets
        leftPosition={layout.leftEnd.map(value => value * layout.scale) as [number, number, number]}
        rightPosition={layout.rightEnd.map(value => value * layout.scale) as [number, number, number]}
        leftTargetElement={leftTargetElement}
        rightTargetElement={rightTargetElement}
      />
      {drawPileCount > 0 && <DrawStack count={drawPileCount} position={drawPilePosition} reducedMotion={reducedMotion} />}
    </>
  );
}
