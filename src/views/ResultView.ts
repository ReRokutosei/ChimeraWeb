import { state, type SplitImageResult } from '../state';
import { t } from '../i18n';
import JSZip from 'jszip';
import { getCellFilename, getFormatDetails } from '../output';
import { ObjectUrlRegistry } from '../object-url';
import { SPLIT_WARNING_TOTAL_SLICES, isSeamlessHorizontalSplit } from '../split-config';

const previewUrls = new ObjectUrlRegistry();

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function downloadZip(results: SplitImageResult[], zipName: string): Promise<void> {
  const zip = new JSZip();
  const includeImageOrdinal = results.length > 1;
  for (const [imageIndex, r] of results.entries()) {
    for (const cell of r.cells) {
      const fileName = getCellFilename(
        r.imageName,
        { rows: r.rows, cols: r.cols },
        cell.index,
        r.format,
        includeImageOrdinal ? imageIndex : undefined
      );
      zip.file(fileName, cell.blob);
    }
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(zipBlob, zipName);
}

export function renderResultView(container: HTMLElement): void {
  previewUrls.revokeAll();
  state.cleanup();
  container.innerHTML = '';

  const bar = document.createElement('div');
  bar.className = 'top-bar';

  const backBtn = document.createElement('button');
  backBtn.className = 'back-btn';
  backBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg> ' + t('back');
  backBtn.addEventListener('click', () => {
    previewUrls.revokeAll();
    state.view = 'main';
    state.resultType = null;
    state.resultBlob = null;
    state.splitResults = null;
    state.notify('view');
  });

  const title = document.createElement('span');
  title.style.fontWeight = '600';
  title.style.fontSize = '16px';
  title.textContent = t('result_title');

  bar.appendChild(backBtn);
  bar.appendChild(title);
  bar.appendChild(document.createElement('div'));
  container.appendChild(bar);

  const resultContainer = document.createElement('div');
  resultContainer.className = 'result-container';

  if (state.resultType === 'stitch' && state.resultBlob) {
    renderStitchResult(resultContainer);
  } else if (state.resultType === 'split' && state.splitResults) {
    renderSplitResultUI(resultContainer);
  }

  container.appendChild(resultContainer);
}

function renderStitchResult(container: HTMLElement): void {
  const previewArea = document.createElement('div');
  previewArea.className = 'preview-area';
  const blobUrl = previewUrls.create(state.resultBlob!);
  const img = document.createElement('img');
  img.src = blobUrl;
  img.alt = t('result_title');
  previewArea.appendChild(img);
  container.appendChild(previewArea);

  const actions = document.createElement('div');
  actions.className = 'result-actions';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'download-btn';
  const ext = getFormatDetails(state.resultFormat).extension;
  saveBtn.textContent = t('save_as', { fmt: state.resultFormat.toUpperCase() });
  saveBtn.addEventListener('click', () => {
    downloadBlob(state.resultBlob!, `chimera_stitch_${Date.now()}.${ext}`);
  });
  actions.appendChild(saveBtn);
  container.appendChild(actions);
}

function renderSplitResultUI(container: HTMLElement): void {
  previewUrls.revokeAll();
  container.innerHTML = '';

  const results = state.splitResults!;
  const total = results.length;
  const isMulti = total > 1;
  const idx = state.currentSplitImageIndex;
  const current = results[idx];

  if (!current) return;

  const header = document.createElement('div');
  header.style.cssText = 'font-size:14px;color:var(--text-secondary);margin-bottom:12px;text-align:center;';
  header.textContent = isMulti ? `${current.imageName}  (${idx + 1}/${total})` : current.imageName;
  container.appendChild(header);

  // Seamless ribbon preview for horizontal single-row splits (1xN)
  if (isSeamlessHorizontalSplit({ rows: current.rows, cols: current.cols })) {
    const ribbonCard = document.createElement('div');
    ribbonCard.className = 'seamless-ribbon-card';

    const ribbonHeader = document.createElement('div');
    ribbonHeader.className = 'seamless-ribbon-header';
    ribbonHeader.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px">view_carousel</span> ${t('seamless_preview')}`;
    ribbonCard.appendChild(ribbonHeader);

    const ribbonTrack = document.createElement('div');
    ribbonTrack.className = 'seamless-ribbon-track';
    if (current.cols > 4) {
      ribbonTrack.classList.add('is-scrollable');
    }

    for (const cell of current.cells) {
      const cellWrap = document.createElement('div');
      cellWrap.className = 'seamless-ribbon-cell';
      
      const img = document.createElement('img');
      img.src = previewUrls.create(cell.blob);
      
      const badge = document.createElement('span');
      badge.className = 'seamless-ribbon-badge';
      badge.textContent = String(cell.index + 1).padStart(2, '0');
      
      cellWrap.appendChild(img);
      cellWrap.appendChild(badge);
      ribbonTrack.appendChild(cellWrap);
    }

    ribbonCard.appendChild(ribbonTrack);
    container.appendChild(ribbonCard);
  }

  // Prev / Next navigation (hidden when only 1 image)
  if (isMulti) {
    const navRow = document.createElement('div');
    navRow.style.cssText = 'display:flex;gap:12px;margin-bottom:12px;justify-content:center;';

    const prevBtn = document.createElement('button');
    prevBtn.className = 'download-btn';
    prevBtn.textContent = t('prev');
    prevBtn.disabled = idx === 0;
    prevBtn.style.opacity = idx === 0 ? '0.4' : '';
    prevBtn.addEventListener('click', () => {
      if (state.currentSplitImageIndex > 0) {
        state.currentSplitImageIndex--;
        renderSplitResultUI(container);
      }
    });

    const nextBtn = document.createElement('button');
    nextBtn.className = 'download-btn';
    nextBtn.textContent = t('next');
    nextBtn.disabled = idx >= total - 1;
    nextBtn.style.opacity = idx >= total - 1 ? '0.4' : '';
    nextBtn.addEventListener('click', () => {
      if (state.currentSplitImageIndex < total - 1) {
        state.currentSplitImageIndex++;
        renderSplitResultUI(container);
      }
    });

    navRow.appendChild(prevBtn);
    navRow.appendChild(nextBtn);
    container.appendChild(navRow);
  }

  // Save buttons
  const saveRow = document.createElement('div');
  saveRow.style.cssText = 'display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap;justify-content:center;';

  const baseName = current.imageName.replace(/\.[^.]+$/, '');
  const confirmLargeSave = (count: number): boolean => {
    if (count <= SPLIT_WARNING_TOTAL_SLICES) return true;
    return window.confirm(t('split_confirm_save', { n: count }));
  };

  // ZIP Download button
  const zipBtn = document.createElement('button');
  zipBtn.className = 'download-btn';
  zipBtn.textContent = t('download_zip');
  zipBtn.addEventListener('click', async () => {
    if (!confirmLargeSave(current.cells.length)) return;
    await downloadZip([current], `${baseName}_split.zip`);
  });
  saveRow.appendChild(zipBtn);

  if (isMulti) {
    const saveAllBtn = document.createElement('button');
    saveAllBtn.className = 'download-btn';
    saveAllBtn.textContent = t('save_all');
    saveAllBtn.title = t('save_all_title', { n: total });
    saveAllBtn.addEventListener('click', async () => {
      const totalCells = results.reduce((sum, r) => sum + r.cells.length, 0);
      if (!confirmLargeSave(totalCells)) return;
      await downloadZip(results, `chimera_all_split.zip`);
    });
    saveRow.appendChild(saveAllBtn);
  }

  const saveCurrentBtn = document.createElement('button');
  saveCurrentBtn.className = 'download-btn';
  saveCurrentBtn.textContent = t('save_current');
  saveCurrentBtn.title = t('save_current_title', { name: current.imageName });
  saveCurrentBtn.addEventListener('click', () => {
    if (!confirmLargeSave(current.cells.length)) return;
    for (const cell of current.cells) {
      const fileName = getCellFilename(
        current.imageName,
        { rows: current.rows, cols: current.cols },
        cell.index,
        current.format
      );
      downloadBlob(cell.blob, fileName);
    }
  });
  saveRow.appendChild(saveCurrentBtn);
  container.appendChild(saveRow);

  const hint = document.createElement('p');
  hint.style.cssText = 'margin-bottom:12px;font-size:13px;color:var(--text-secondary);text-align:center;';
  hint.textContent = t('click_download');
  container.appendChild(hint);

  const grid = document.createElement('div');
  grid.className = 'split-grid';
  grid.style.gridTemplateColumns = `repeat(${current.cols}, minmax(0, 1fr))`;

  for (const cell of current.cells) {
    const cellDiv = document.createElement('div');
    cellDiv.className = 'cell';
    const url = previewUrls.create(cell.blob);
    const cImg = document.createElement('img');
    cImg.src = url;
    cImg.alt = `cell_${cell.index}`;
    cImg.addEventListener('click', () => {
      const fileName = getCellFilename(
        current.imageName,
        { rows: current.rows, cols: current.cols },
        cell.index,
        current.format
      );
      downloadBlob(cell.blob, fileName);
    });
    cImg.title = `${t('click_download')} (${String(cell.index + 1).padStart(2, '0')})`;
    
    const badge = document.createElement('span');
    badge.className = 'seamless-ribbon-badge';
    badge.textContent = String(cell.index + 1).padStart(2, '0');

    cellDiv.appendChild(cImg);
    cellDiv.appendChild(badge);
    grid.appendChild(cellDiv);
  }
  container.appendChild(grid);
}
