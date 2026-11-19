
import type { PlacedTile } from '../types';

export interface ChainSlot {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: 0 | 90;
  dir: 1 | -1;
  flip: boolean;
}

export interface ChainLayout {
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  cellWidth: number;
  rowHeight: number;
  scale: number;
  offsetX: number;
  slots: ChainSlot[];
  /**
   * True when the readable tile floor no longer fits inside the given box.
   * The caller should let the viewport scroll instead of clipping the chain.
   */
  needsScroll: boolean;
  /** Canvas width the caller should reserve (includes end-marker gutters). */
  contentWidth: number;
  /** Canvas height of the rendered chain. */
  contentHeight: number;
}

export interface ChainLayoutOptions {
  /**
   * Horizontal space reserved on each side for the interactive end markers.
   * Defaults to 0 so existing (Solo) behaviour is unchanged.
   */
  endMarkerSpace?: number;
  /**
   * Smallest readable tile size. When the fitted size would be smaller, the
   * layout keeps this size and reports `needsScroll` instead of shrinking.
   */
  minTileWidth?: number;
  minTileHeight?: number;
  baseTileWidth?: number;
  baseTileHeight?: number;
}

interface RowMetrics {
  widths: number[];
  heights: number[];
  contentWidth: number;
  contentHeight: number;
}

interface SlotGeometry {
  slots: ChainSlot[];
  contentWidth: number;
  contentHeight: number;
}

export function calculateChainLayout(
  chain: PlacedTile[],
  availableWidth: number,
  availableHeight: number,
  mobile: boolean,
  options: ChainLayoutOptions = {},
): ChainLayout {
  const baseTileWidth = options.baseTileWidth ?? (mobile ? 64 : 96);
  const baseTileHeight = options.baseTileHeight ?? (mobile ? 32 : 48);
  const gap = 0;
  const endMarkerSpace = Math.max(0, options.endMarkerSpace ?? 0);
  const minTileWidth = Math.max(1, options.minTileWidth ?? 20);
  const minTileHeight = Math.max(1, options.minTileHeight ?? 14);

  const safeWidth = Math.max(1, availableWidth - 12 - endMarkerSpace * 2);
  const safeHeight = Math.max(1, availableHeight - 12);

  if (chain.length === 0) {
    return {
      columns: 1,
      rows: 1,
      tileWidth: baseTileWidth,
      tileHeight: baseTileHeight,
      cellWidth: baseTileWidth,
      rowHeight: baseTileHeight,
      scale: 1,
      offsetX: 0,
      slots: [],
      needsScroll: false,
      contentWidth: baseTileWidth + endMarkerSpace * 2,
      contentHeight: baseTileHeight,
    };
  }

  // Belokan hanya terjadi pada akhir baris yang masih berlanjut.
  // Double di tengah baris tetap horizontal agar rantai tidak terputus.
  const isPerpendicular = (
    index: number,
    columns: number,
  ): boolean =>
    index < chain.length - 1 &&
    (index + 1) % columns === 0;

  const getTileWidth = (
    index: number,
    columns: number,
    tileWidth: number,
    tileHeight: number,
  ): number => isPerpendicular(index, columns) ? tileHeight : tileWidth;

  const getTileHeight = (
    index: number,
    columns: number,
    tileWidth: number,
    tileHeight: number,
  ): number => isPerpendicular(index, columns) ? tileWidth : tileHeight;

  const buildSlotGeometry = (
    columns: number,
    tileWidth: number,
    tileHeight: number,
  ): SlotGeometry => {
    const rows = Math.ceil(chain.length / columns);
    const rawSlots: ChainSlot[] = [];
    let rowY = 0;
    let rowStartX = 0;
    let minX = 0;
    let maxX = 0;

    for (let row = 0; row < rows; row += 1) {
      const start = row * columns;
      const end = Math.min(chain.length, start + columns);
      const direction: 1 | -1 = row % 2 === 0 ? 1 : -1;
      const rowHasTurn = end < chain.length;
      const rowHeight = rowHasTurn ? tileWidth : tileHeight;
      let endpointX = rowStartX;

      for (let index = start; index < end; index += 1) {
        const perpendicular = isPerpendicular(index, columns);
        const width = getTileWidth(index, columns, tileWidth, tileHeight);
        const height = getTileHeight(index, columns, tileWidth, tileHeight);
        let x: number;

        if (perpendicular) {
          // Keep the turn outside the preceding horizontal card. The next
          // row starts from the opposite edge of this vertical card.
          x = direction === 1 ? endpointX : endpointX - width;
        } else if (direction === 1) {
          x = endpointX;
          endpointX += width;
        } else {
          x = endpointX - width;
          endpointX -= width;
        }

        rawSlots.push({
          x,
          y: rowY,
          width,
          height,
          rotation: perpendicular ? 90 : 0,
          dir: direction,
          // A vertical card is read top-to-bottom through the turn.
          flip: perpendicular ? false : direction === -1,
        });
        if (perpendicular) {
          endpointX = x + (direction === 1 ? 0 : width);
        }
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x + width);
      }

      rowStartX = endpointX;
      rowY += rowHeight;
    }

    return {
      slots: rawSlots.map(slot => ({ ...slot, x: slot.x - minX })),
      contentWidth: maxX - minX,
      contentHeight: rowY,
    };
  };

  const measureLayout = (
    columns: number,
    tileWidth: number,
    tileHeight: number,
  ): RowMetrics => {
    const rows = Math.ceil(chain.length / columns);
    const widths: number[] = [];
    const heights: number[] = [];

    for (let row = 0; row < rows; row += 1) {
      const start = row * columns;
      const end = Math.min(chain.length, start + columns);

      let rowWidth = 0;
      let rowHeight = 0;

      for (let index = start; index < end; index += 1) {
        // Lebar baris harus dihitung dari lebar aktual kartu.
        rowWidth += getTileWidth(
          index,
          columns,
          tileWidth,
          tileHeight,
        );

        rowHeight = Math.max(
          rowHeight,
          getTileHeight(
            index,
            columns,
            tileWidth,
            tileHeight,
          ),
        );
      }

      rowWidth += Math.max(0, end - start - 1) * gap;

      widths.push(rowWidth);
      heights.push(rowHeight);
    }

    const geometry = buildSlotGeometry(columns, tileWidth, tileHeight);

    return {
      widths,
      heights,
      contentWidth: geometry.contentWidth,
      contentHeight: geometry.contentHeight,
    };
  };

  // Batasi panjang baris agar kartu tidak memenuhi satu baris
  // sampai keluar dari area papan.
  const maxColumns = Math.min(
    chain.length,
    mobile ? 4 : 8,
  );

  let best = {
    columns: maxColumns,
    rows: Math.ceil(chain.length / maxColumns),
    scale: -1,
  };

  // Cari kombinasi kolom dan skala yang paling sesuai dengan papan.
  for (let columns = 1; columns <= maxColumns; columns += 1) {
    const rows = Math.ceil(chain.length / columns);

    const metrics = measureLayout(
      columns,
      baseTileWidth,
      baseTileHeight,
    );

    const scale = Math.min(
      1,
      safeWidth / metrics.contentWidth,
      safeHeight / metrics.contentHeight,
    );

    const betterScale = scale > best.scale + 0.0001;
    const sameScale = Math.abs(scale - best.scale) <= 0.0001;

    // Jika skalanya setara, utamakan lebih sedikit baris.
    if (
      betterScale ||
      (sameScale && rows < best.rows) ||
      (sameScale &&
        rows === best.rows &&
        columns > best.columns)
    ) {
      best = { columns, rows, scale };
    }
  }

  const tileWidth = Math.max(
    minTileWidth,
    Math.round(baseTileWidth * best.scale),
  );

  const tileHeight = Math.max(
    minTileHeight,
    Math.round(baseTileHeight * best.scale),
  );

  const metrics = measureLayout(
    best.columns,
    tileWidth,
    tileHeight,
  );

  const rawContentWidth = metrics.contentWidth;
  const contentHeight = metrics.contentHeight;

  // If the readable floor no longer fits, stop shrinking and let the
  // viewport scroll. Offsets stay at the reserved marker gutter so the
  // interactive end markers remain reachable at the start of the scroll.
  const needsScroll = rawContentWidth > safeWidth + 0.5 || contentHeight > safeHeight + 0.5;

  const offsetX = needsScroll
    ? endMarkerSpace
    : Math.max(0, (availableWidth - rawContentWidth) / 2);

  const offsetY = needsScroll
    ? 0
    : Math.max(0, (availableHeight - contentHeight) / 2);

  const geometry = buildSlotGeometry(
    best.columns,
    tileWidth,
    tileHeight,
  );
  const slots = geometry.slots.map(slot => ({
    ...slot,
    x: offsetX + slot.x,
    y: offsetY + slot.y,
  }));

  return {
    columns: best.columns,
    rows: best.rows,
    tileWidth,
    tileHeight,
    cellWidth: tileWidth,
    rowHeight: Math.max(...metrics.heights),
    scale: best.scale,
    offsetX,
    slots,
    needsScroll,
    contentWidth: needsScroll ? rawContentWidth + endMarkerSpace * 2 : rawContentWidth,
    contentHeight,
  };
}
