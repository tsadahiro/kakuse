// App.tsx
import React, { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Environment } from "@react-three/drei";
import * as THREE from "three";

/** ========= 幾何 / 位置ユーティリティ ========= **/
type Vec = [number, number, number];
const POSITIONS: Vec[] = [
  [ 1,  1,  1], // idx 0: ここが完成時の空き
  [ 1, -1,  1],
  [-1,  1,  1],
  [-1, -1,  1],
  [ 1,  1, -1],
  [ 1, -1, -1],
  [-1,  1, -1],
  [-1, -1, -1],
];
const manhattan3 = (a: Vec, b: Vec) => Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]) + Math.abs(a[2]-b[2]);
const isNeighborIndex = (i: number, j: number) => manhattan3(POSITIONS[i], POSITIONS[j]) === 2;

// 位置→インデックス / インデックス→位置
const posToIndex = (p: Vec) => POSITIONS.findIndex(q => q[0]===p[0] && q[1]===p[1] && q[2]===p[2]);
const indexToPos  = (idx: number): Vec => POSITIONS[idx];

/** ========= 見た目（面） ========= **/
const Face: React.FC<{ color: string; position: [number, number, number]; rotation: [number, number, number]; }> = ({ color, position, rotation }) => (
  <mesh position={position} rotation={rotation}>
    <planeGeometry args={[2, 2]} />
    <meshStandardMaterial color={color} side={2} />
  </mesh>
);

/** ========= キューブ（6枚の平面で構成） ========= **/
type FaceKey = "x+" | "x-" | "y+" | "y-" | "z+" | "z-";
type CubeData = { id: number; redFaces: FaceKey[] };

const KakuseCube: React.FC<{
  cube: CubeData;
  pos: Vec;
  onPointerDown: (id: number) => void;
  onHover: (id: number | null) => void;
  highlight: boolean;
}> = ({ cube, pos, onPointerDown, onHover, highlight }) => {
  const ref = useRef<THREE.Group>(null!);
  const target = useMemo(() => new THREE.Vector3(pos[0], pos[1], pos[2]), [pos]);
  useFrame((_, dt) => { ref.current.position.lerp(target, 1 - Math.pow(0.0001, dt)); });

  const isRed = (f: FaceKey) => cube.redFaces.includes(f);

  return (
    <group
      ref={ref}
      onPointerDown={(e) => { e.stopPropagation(); onPointerDown(cube.id); onHover(null); }}
      onPointerOver={(e) => { e.stopPropagation(); onHover(cube.id); }}
      onPointerOut={() => onHover(null)}
    >
      {/* 6 面 */}
      <Face color={isRed("x+") ? "red" : "white"} position={[ 1, 0, 0]} rotation={[0,  Math.PI/2, 0]} />
      <Face color={isRed("x-") ? "red" : "white"} position={[-1, 0, 0]} rotation={[0, -Math.PI/2, 0]} />
      <Face color={isRed("y+") ? "red" : "white"} position={[0,  1, 0]} rotation={[ Math.PI/2, 0, 0]} />
      <Face color={isRed("y-") ? "red" : "white"} position={[0, -1, 0]} rotation={[-Math.PI/2, 0, 0]} />
      <Face color={isRed("z+") ? "red" : "white"} position={[0, 0,  1]} rotation={[0, 0, 0]} />
      <Face color={isRed("z-") ? "red" : "white"} position={[0, 0, -1]} rotation={[0, Math.PI, 0]} />

      {highlight && (
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(2.06, 2.06, 2.06)]} />
          <lineBasicMaterial color="yellow" linewidth={3} />
        </lineSegments>
      )}
    </group>
  );
};

/** ========= パズル状態（ボード） ========= **
 * board は長さ 8 の配列。各要素は「その位置にいるキューブのID」、0 は空き。
 * 例: [0,1,2,3,4,5,6,7] は idx0 が空き、他は id=1..7 が順に入っている。
 */
type Board = number[]; // len=8, 値は 0..7（0=empty）

// 現在の board から空きの位置インデックスを取得
const emptyIndex = (b: Board) => b.findIndex(v => v === 0);

// board を key 文字列へ（BFS 用）
const keyOf = (b: Board) => b.join(",");

// 隣接手：空きと隣接する位置にいるキューブ id を動かす→新しい board を生成
const neighbors = (b: Board): { next: Board; movedId: number }[] => {
  const ei = emptyIndex(b);
  const res: { next: Board; movedId: number }[] = [];
  for (let j = 0; j < 8; j++) {
    if (!isNeighborIndex(ei, j)) continue;
    if (b[j] === 0) continue; // 念のため
    const movedId = b[j];
    const nb = b.slice();
    nb[ei] = movedId;
    nb[j] = 0;
    res.push({ next: nb, movedId });
  }
  return res;
};

/** ========= BFS で最短手順を求める ========= **/
function solveBFS(start: Board, goal: Board): number[] | null {
  const q: Board[] = [start];
  const seen = new Set<string>([keyOf(start)]);
  // 直前状態と動かしたIDを記録
  const parent = new Map<string, { prevKey: string | null; movedId: number | null }>();
  parent.set(keyOf(start), { prevKey: null, movedId: null });

  while (q.length) {
    const cur = q.shift()!;
    if (keyOf(cur) === keyOf(goal)) {
      // 復元
      const pathMoves: number[] = [];
      let curKey = keyOf(cur);
      while (true) {
        const rec = parent.get(curKey)!;
        if (rec.prevKey === null) break;
        pathMoves.push(rec.movedId!);
        curKey = rec.prevKey;
      }
      pathMoves.reverse();
      return pathMoves;
    }
    for (const { next, movedId } of neighbors(cur)) {
      const k = keyOf(next);
      if (seen.has(k)) continue;
      seen.add(k);
      parent.set(k, { prevKey: keyOf(cur), movedId });
      q.push(next);
    }
  }
  return null; // あり得ないはず
}

/** ========= 初期キューブ定義（赤面） ========= **/
const CUBES: CubeData[] = [
  { id: 1, redFaces: ["x-","z-"] },
  { id: 2, redFaces: ["y-","z-"] },
  { id: 3, redFaces: ["x-","y-"] },
  { id: 4, redFaces: ["x+","y+","z-"] },
  { id: 5, redFaces: ["x-","y+","z+"] },
  { id: 6, redFaces: ["x+","y-","z+"] },
  { id: 7, redFaces: ["x+","y+","z+"] },
];

/** ========= 完成状態の board ========= **
 * idx 0 が空き(0)。他の idx には上の CUBES を初期配置どおりに置く。
 * 初期配置（完成形）の各 id の位置インデックス：
 *  id1:(1,-1,1), id2:(-1,1,1), id3:(1,1,-1), id4:(-1,-1,1),
 *  id5:(1,-1,-1), id6:(-1,1,-1), id7:(-1,-1,-1)
 */
const GOAL_BOARD: Board = (() => {
  const board = new Array(8).fill(0) as Board;
  const place = (id: number, v: Vec) => { board[posToIndex(v)] = id; };
  place(1, [ 1,-1, 1]);
  place(2, [-1, 1, 1]);
  place(3, [ 1, 1,-1]);
  place(4, [-1,-1, 1]);
  place(5, [ 1,-1,-1]);
  place(6, [-1, 1,-1]);
  place(7, [-1,-1,-1]);
  // 空きは (1,1,1) = idx 0 → 既に 0
  return board;
})();

/** ========= シーン（状態管理 / シャッフル / ソルブ） ========= **/
const KakuseScene: React.FC<{
  expose: (api: {
    shuffle: (steps: number) => void;
    reset: () => void;
    solve: () => void;
    isSolving: () => boolean;
  }) => void;
}> = ({ expose }) => {

  // board 状態（初期＝完成）
  const [board, setBoard] = useState<Board>(GOAL_BOARD.slice());
  const [hoverId, setHoverId] = useState<number | null>(null);
  const solvingRef = useRef(false);

  // board → それぞれの cube の現在位置 Vec
  const cubePos = (id: number): Vec => {
    const idx = board.findIndex(v => v === id);
    return indexToPos(idx);
  };

  // クリック移動（合法なら 1 手進める）
  const moveById = (id: number) => {
    if (solvingRef.current) return; // 再生中は手入力無効
    // 空きと隣接しているかチェック
    const ei = emptyIndex(board);
    const ci = board.findIndex(v => v === id);
    if (!isNeighborIndex(ei, ci)) return;
    setBoard(b => {
      const ei2 = emptyIndex(b);
      const ci2 = b.findIndex(v => v === id);
      if (!isNeighborIndex(ei2, ci2)) return b; // 念のため
      const nb = b.slice();
      nb[ei2] = id; nb[ci2] = 0;
      return nb;
    });
  };

  // 合法ランダムムーブ 1手
  const randomMoveOnce = () => {
    setBoard(b => {
      const ei = emptyIndex(b);
      const candidates: number[] = [];
      for (let j=0;j<8;j++){
        if (isNeighborIndex(ei, j) && b[j] !== 0) candidates.push(b[j]);
      }
      if (candidates.length === 0) return b;
      const id = candidates[Math.floor(Math.random()*candidates.length)];
      const nb = b.slice();
      const ci = nb.findIndex(v => v === id);
      nb[ei] = id; nb[ci] = 0;
      return nb;
    });
  };

  // シャッフル（合法手 N 回）
  const shuffle = (N: number) => {
    if (solvingRef.current) return;
    let i = 0;
    const step = () => {
      randomMoveOnce();
      i++;
      if (i < N) setTimeout(step, 30);
    };
    step();
  };

  // リセット（完成形へ）
  const reset = () => {
    if (solvingRef.current) return;
    setBoard(GOAL_BOARD.slice());
  };

  // ソルブ（BFS 最短）→ アニメ再生
  const solve = () => {
    if (solvingRef.current) return;
    const start = board.slice();
    const moves = solveBFS(start, GOAL_BOARD);
    if (!moves || moves.length === 0) return;
    solvingRef.current = true;

    let i = 0;
    const tick = () => {
      setBoard(b => {
        const id = moves[i];
        const ei = emptyIndex(b);
        const ci = b.findIndex(v => v === id);
        // 安全チェック（常に隣接のはず）
        if (!isNeighborIndex(ei, ci)) return b;
        const nb = b.slice();
        nb[ei] = id; nb[ci] = 0;
        return nb;
      });
      i++;
      if (i < moves.length) {
        setTimeout(tick, 120); // 再生速度（ms/手）
      } else {
        solvingRef.current = false;
      }
    };
    tick();
  };

  // API を上位へ公開（UI ボタンから操作）
  expose({
    shuffle,
    reset,
    solve,
    isSolving: () => solvingRef.current,
  });

  // 空きに隣接しているか（ハイライト条件）
  const emptyIdx = emptyIndex(board);
  const canMove = (id: number) => {
    const ci = board.findIndex(v => v === id);
    return isNeighborIndex(emptyIdx, ci);
  };

  return (
    <>
      {CUBES.map(c => (
        <KakuseCube
          key={c.id}
          cube={c}
          pos={cubePos(c.id)}
          onPointerDown={moveById}
          onHover={setHoverId}
          highlight={hoverId === c.id && canMove(c.id)}
        />
      ))}

      <ambientLight intensity={0.6} />
      <directionalLight position={[6, 8, 6]} intensity={1.2} />
      <Environment preset="city" />
    </>
  );
};

/** ========= ルート（UI と Canvas） ========= **/
const App: React.FC = () => {
  const sceneAPI = useRef<{
    shuffle: (n: number) => void;
    reset: () => void;
    solve: () => void;
    isSolving: () => boolean;
  } | null>(null);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#0b1020", position: "relative" }}>
      <Canvas camera={{ position: [12, 10, 14], fov: 40 }}>
        <color attach="background" args={["#0b1020"]} />
        <KakuseScene expose={(api) => (sceneAPI.current = api)} />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={8} maxDistance={40} />
      </Canvas>

      {/* UI（Canvas の外側） */}
      <div style={{ position: "absolute", top: 16, left: 16, color: "white", fontFamily: "sans-serif" }}>
        <h1 style={{ margin: "4px 0 8px" }}>🧩 kakuse </h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => sceneAPI.current && !sceneAPI.current.isSolving() && sceneAPI.current.shuffle(60)}
            title="合法手を 60 回ランダムに打ってシャッフル"
          >
            🔀 Shuffle (60)
          </button>
          <button
            onClick={() => sceneAPI.current && !sceneAPI.current.isSolving() && sceneAPI.current.reset()}
            title="完成状態へ戻す"
          >
            ♻️ Reset
          </button>
          {/*<button
            onClick={() => sceneAPI.current && !sceneAPI.current.isSolving() && sceneAPI.current.solve()}
            title="現在の状態から BFS で最短手順を求めて再生"
          >
            ✅ Solve (shortest)
          </button>*/}
        </div>
        <p style={{ marginTop: 8, fontSize: 12, opacity: 0.8 }}>
          ・解空間は 8!/2 = 20160（偶置換クラス）。<br/>
        </p>
      </div>
    </div>
  );
};

export default App;

// App.tsx
//import React, { useMemo, useRef, useState } from "react";
//import { Canvas, useFrame } from "@react-three/fiber";
//import { OrbitControls, Environment } from "@react-three/drei";
//import * as THREE from "three";
//
//type Vec = [number, number, number];
////const eq = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
//const dist = (a: Vec, b: Vec) =>
//  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
//const isAdjacent = (a: Vec, b: Vec) => dist(a, b) === 2;
//
//// ──────────────────────────────
//// Face
//// ──────────────────────────────
//const Face: React.FC<{ color: string; position: [number, number, number]; rotation: [number, number, number]; }> = ({
//  color,
//  position,
//  rotation,
//}) => (
//  <mesh position={position} rotation={rotation}>
//    <planeGeometry args={[2, 2]} />
//    <meshStandardMaterial color={color} side={2} />
//  </mesh>
//);
//
//// ──────────────────────────────
//// Cube
//// ──────────────────────────────
//const KakuseCube: React.FC<{
//  cube: { id: number; pos: Vec; redFaces: string[] };
//  onMove: (id: number) => void;
//  onHover: (id: number | null) => void;
//  isHighlighted: boolean;
//}> = ({ cube, onMove, onHover, isHighlighted }) => {
//  const ref = useRef<THREE.Group>(null!);
//  const target = useMemo(
//    () => new THREE.Vector3(cube.pos[0], cube.pos[1], cube.pos[2]),
//    [cube.pos]
//  );
//
//  useFrame((_, dt) => {
//    ref.current.position.lerp(target, 1 - Math.pow(0.0001, dt));
//  });
//
//  const isRed = (f: string) => cube.redFaces.includes(f);
//
//  return (
//    <group
//      ref={ref}
//      // ✅ pointerDownに変更
//      onPointerDown={(e) => {
//        e.stopPropagation();
//        onMove(cube.id);
//        onHover(null);
//      }}
//      onPointerOver={(e) => {
//        e.stopPropagation();
//        onHover(cube.id);
//      }}
//      onPointerOut={() => onHover(null)}
//    >
//      <Face color={isRed("x+") ? "red" : "white"} position={[1, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
//      <Face color={isRed("x-") ? "red" : "white"} position={[-1, 0, 0]} rotation={[0, -Math.PI / 2, 0]} />
//      <Face color={isRed("y+") ? "red" : "white"} position={[0, 1, 0]} rotation={[Math.PI / 2, 0, 0]} />
//      <Face color={isRed("y-") ? "red" : "white"} position={[0, -1, 0]} rotation={[-Math.PI / 2, 0, 0]} />
//      <Face color={isRed("z+") ? "red" : "white"} position={[0, 0, 1]} rotation={[0, 0, 0]} />
//      <Face color={isRed("z-") ? "red" : "white"} position={[0, 0, -1]} rotation={[0, Math.PI, 0]} />
//
//      {/* 枠線（hover + move可能） */}
//      {isHighlighted && (
//        <lineSegments>
//          <edgesGeometry args={[new THREE.BoxGeometry(2.05, 2.05, 2.05)]} />
//          <lineBasicMaterial color="yellow" linewidth={3} />
//        </lineSegments>
//      )}
//    </group>
//  );
//};
//
//// ──────────────────────────────
//// シーン
//// ──────────────────────────────
//const KakuseScene: React.FC = () => {
//  const initialCubes = useMemo(
//    () => [
//      { id: 1, pos: [1, -1, 1], redFaces: ["x-", "z-"] },
//      { id: 2, pos: [-1, 1, 1], redFaces: ["y-", "z-"] },
//      { id: 3, pos: [1, 1, -1], redFaces: ["x-", "y-"] },
//      { id: 4, pos: [-1, -1, 1], redFaces: ["x+", "y+", "z-"] },
//      { id: 5, pos: [1, -1, -1], redFaces: ["x-", "y+", "z+"] },
//      { id: 6, pos: [-1, 1, -1], redFaces: ["x+", "y-", "z+"] },
//      { id: 7, pos: [-1, -1, -1], redFaces: ["x+", "y+", "z+"] },
//    ],
//    []
//  );
//
//  const [cubes, setCubes] = useState(initialCubes);
//  const [empty, setEmpty] = useState<Vec>([1, 1, 1]);
//  const [hoveredId, setHoveredId] = useState<number | null>(null);
//
//  const handleMove = (id: number) => {
//    setCubes((prev) => {
//      const target = prev.find((c) => c.id === id);
//      if (!target) return prev;
//      if (!isAdjacent(target.pos, empty)) return prev;
//      const newPos = empty;
//      const newEmpty = target.pos;
//      const newCubes = prev.map((c) =>
//        c.id === id ? { ...c, pos: newPos } : c
//      );
//      setEmpty(newEmpty);
//      return newCubes;
//    });
//  };
//
//  return (
//    <>
//      {cubes.map((c) => (
//        <KakuseCube
//          key={c.id}
//          cube={c}
//          onMove={handleMove}
//          onHover={(id) => setHoveredId(id)}
//          isHighlighted={hoveredId === c.id && isAdjacent(c.pos as Vec, empty)}
//        />
//      ))}
//      <ambientLight intensity={0.6} />
//      <directionalLight position={[6, 8, 6]} intensity={1.2} />
//      <Environment preset="city" />
//    </>
//  );
//};
//
//// ──────────────────────────────
//// App
//// ──────────────────────────────
//const App: React.FC = () => (
//  <div style={{ width: "100vw", height: "100vh", background: "#0b1020" }}>
//    <Canvas camera={{ position: [10, 8, 12], fov: 40 }}>
//      <color attach="background" args={["#0b1020"]} />
//      <KakuseScene />
//      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={6} maxDistance={30} />
//    </Canvas>
//  </div>
//);
//
//export default App;
