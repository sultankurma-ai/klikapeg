/**
 * Re-export dari aturanGaji.js untuk kompatibilitas ke belakang
 */
export {
  TABEL_GAJI_PP5_2024,
  TABEL_GAJI_PP15_2019,
  DAFTAR_ATURAN_GAJI,
  getAllAturanGaji,
  getStoredCustomAturan,
  saveCustomAturan,
  deleteCustomAturan,
  generateTableByPercentage,
  normalizeGolonganKey,
  getAturanById,
  getGajiFromTable,
  getGajiByAturan,
  getGajiPp5_2024,
  hitungGajiSebelumDanSaatKgb,
  hitungTmtBerikutnya
} from './aturanGaji';
