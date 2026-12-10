import React, { useEffect, useState } from 'react';
import {
  FolderArchive,
  Upload,
  Download,
  Edit3,
  Trash2,
  Search,
  Cloud,
  HardDrive,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  FileText,
  X,
  Save,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile, fileToBase64 } from '../utils/api';
import type {
  AuthUser,
  CloudStorageStatus,
  SchoolClass,
  Subject,
  UploadedFileRecord,
} from '../types/melverse';

const MODULE_LABELS: Record<string, string> = {
  documents: 'Dokumen Umum / Kurikulum',
  dashboard: 'Dashboard Impor Cepat',
  learning_objectives: 'Tujuan Pembelajaran',
  initial_assessments: 'Asesmen Awal',
  assignments: 'Tugas 20 Pertemuan',
  attendance: 'Kehadiran 20 Pertemuan',
  critical_thinking: 'Penalaran Kritis',
  deep_learning: '8 Profil Lulusan & PM',
  daily_tests: 'Ulangan Harian',
  midterm: 'UTS',
  final_exam: 'AAS / UAS',
  grade_weights: 'Bobot Penilaian',
  recapitulation: 'Rekapitulasi Nilai',
  reports: 'Laporan & Kontak Wali',
  students: 'Data Siswa',
  teachers: 'Data Guru',
  classes: 'Data Kelas',
  subjects: 'Mata Pelajaran & KKTP',
  settings: 'Impor Nilai Pengaturan',
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileStorageView({
  user,
  subjects,
  classes,
  semesterId,
  academicYearId,
}: {
  user: AuthUser;
  subjects: Subject[];
  classes: SchoolClass[];
  semesterId: number;
  academicYearId: number;
}) {
  const canCreate = user.role === 'admin' || user.role === 'guru' || user.role === 'wali_kelas';
  const [files, setFiles] = useState<UploadedFileRecord[]>([]);
  const [storageStatus, setStorageStatus] = useState<CloudStorageStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterModule, setFilterModule] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('');

  // Upload form
  const [uploadFileObj, setUploadFileObj] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [moduleKey, setModuleKey] = useState('documents');
  const [subjectId, setSubjectId] = useState<string>(
    user.role === 'guru' && user.subject_ids?.length ? String(user.subject_ids[0]) : ''
  );
  const [classId, setClassId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [fileInputKey, setFileInputKey] = useState(0);

  // Edit modal state
  const [editingFile, setEditingFile] = useState<UploadedFileRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editModuleKey, setEditModuleKey] = useState('documents');
  const [editSubjectId, setEditSubjectId] = useState<string>('');
  const [editClassId, setEditClassId] = useState<string>('');
  const [editDescription, setEditDescription] = useState('');
  const [editReplacementFile, setEditReplacementFile] = useState<File | null>(null);

  // Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const allowedSubjectsForWrite =
    user.role === 'guru' && (user.subject_ids || []).length > 0
      ? subjects.filter((s) => user.subject_ids!.includes(s.id))
      : subjects;

  const showMsg = (ok: boolean, text: string) => {
    setBanner({ ok, text });
    setTimeout(() => setBanner(null), 6000);
  };

  const loadFiles = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (filterModule) qs.set('module_key', filterModule);
      if (filterSubjectId) qs.set('subject_id', filterSubjectId);
      const data = await apiFetch<{ files: UploadedFileRecord[]; storage_status: CloudStorageStatus }>(
        `/api/files?${qs.toString()}`
      );
      setFiles(data.files || []);
      setStorageStatus(data.storage_status || null);
    } catch (err) {
      showMsg(false, (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFiles();
  }, [filterModule, filterSubjectId]);

  const canModifyRecord = (f: UploadedFileRecord): boolean => {
    if (user.role === 'admin') return true;
    if (user.role === 'guru') {
      const ownsFile = f.uploaded_by_user_id === user.id;
      const ownsSubject = f.subject_id ? (user.subject_ids || []).includes(f.subject_id) : false;
      return ownsFile || ownsSubject;
    }
    if (user.role === 'wali_kelas') {
      return f.uploaded_by_user_id === user.id;
    }
    return false;
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFileObj) {
      showMsg(false, 'Pilih berkas terlebih dahulu sebelum mengunggah.');
      return;
    }
    if (uploadFileObj.size > 5 * 1024 * 1024) {
      showMsg(false, 'Ukuran berkas maksimal 5 MB per berkas.');
      return;
    }
    setBusy(true);
    try {
      const content_base64 = await fileToBase64(uploadFileObj);
      await apiFetch('/api/files', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || uploadFileObj.name,
          file_name: uploadFileObj.name,
          mime_type: uploadFileObj.type || 'application/octet-stream',
          module_key: moduleKey,
          subject_id: subjectId ? Number(subjectId) : null,
          class_id: classId ? Number(classId) : null,
          semester_id: semesterId,
          academic_year_id: academicYearId,
          description: description.trim(),
          content_base64,
        }),
      });
      setUploadFileObj(null);
      setTitle('');
      setDescription('');
      setFileInputKey((k) => k + 1);
      showMsg(true, `Berkas "${uploadFileObj.name}" berhasil disimpan permanen ke Penyimpan Berkas.`);
      await loadFiles();
    } catch (err) {
      showMsg(false, (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (f: UploadedFileRecord) => {
    setEditingFile(f);
    setEditTitle(f.title);
    setEditModuleKey(f.module_key || 'documents');
    setEditSubjectId(f.subject_id ? String(f.subject_id) : '');
    setEditClassId(f.class_id ? String(f.class_id) : '');
    setEditDescription(f.description || '');
    setEditReplacementFile(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFile) return;
    if (editReplacementFile && editReplacementFile.size > 5 * 1024 * 1024) {
      showMsg(false, 'Ukuran berkas pengganti maksimal 5 MB.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: editTitle.trim() || editingFile.file_name,
        module_key: editModuleKey,
        subject_id: editSubjectId ? Number(editSubjectId) : null,
        class_id: editClassId ? Number(editClassId) : null,
        description: editDescription.trim(),
      };
      if (editReplacementFile) {
        payload.file_name = editReplacementFile.name;
        payload.mime_type = editReplacementFile.type || 'application/octet-stream';
        payload.content_base64 = await fileToBase64(editReplacementFile);
      }
      await apiFetch(`/api/files/${editingFile.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditingFile(null);
      showMsg(true, 'Informasi dan berkas berhasil diperbarui.');
      await loadFiles();
    } catch (err) {
      showMsg(false, (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/files/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      showMsg(true, 'Berkas berhasil dihapus dari Penyimpan Berkas.');
      await loadFiles();
    } catch (err) {
      showMsg(false, (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Storage Persistence Banner */}
      <div className="bg-white/95 border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-700">
              <FolderArchive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#17325C]">
                Penyimpan Berkas Permanen & Arsip Upload
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Semua berkas Excel nilai, daftar siswa/guru, atau dokumen modul yang diunggah tersimpan otomatis, dapat diedit, dan diunduh kembali kapan saja.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadFiles()}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan Daftar
          </button>
        </div>

        {storageStatus && storageStatus.mode === 'cloud_blob' && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
            <Cloud className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold">Sinkronisasi Cloud Vercel Blob Aktif</div>
              <div>
                Seluruh nilai, akun, perubahan data, dan berkas unggahan disinkronkan otomatis ke cloud permanen sehingga tidak hilang saat aplikasi diperbarui atau dibuka dari perangkat mana pun.
                {storageStatus.lastSyncedAt && (
                  <span className="ml-1.5 font-mono text-[11px] text-emerald-700">
                    (Terakhir sinkron: {storageStatus.lastSyncedAt})
                  </span>
                )}
              </div>
              {storageStatus.lastError && (
                <div className="text-red-700 font-medium">Catatan sinkron: {storageStatus.lastError}</div>
              )}
            </div>
          </div>
        )}

        {storageStatus && storageStatus.mode === 'local_disk' && (
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 flex items-start gap-2.5">
            <HardDrive className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Penyimpanan Database Server Lokal Permanen</div>
              <div>
                Data nilai dan seluruh berkas tersimpan permanen pada basis data utama server (<span className="font-mono">data/melverse.db</span>). Saat dihosting online ke Vercel, aktifkan Vercel Blob Storage agar penyimpanan cloud aktif otomatis.
              </div>
            </div>
          </div>
        )}

        {storageStatus && storageStatus.mode === 'ephemeral_tmp' && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">Perhatian: Penyimpanan Cloud Permanen Vercel Belum Dihubungkan</div>
              <div>
                Saat ini server berjalan di Vercel tanpa <span className="font-mono font-semibold">BLOB_READ_WRITE_TOKEN</span>. Agar perubahan nilai dan berkas upload tidak hilang saat server restart, buka Project Anda di Vercel → menu <span className="font-semibold">Storage</span> → <span className="font-semibold">Create Database</span> → pilih <span className="font-semibold">Blob</span> dan hubungkan ke project ini, lalu <span className="font-semibold">Redeploy</span>.
              </div>
            </div>
          </div>
        )}
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-medium border flex items-center gap-2 ${
            banner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* Upload Form */}
      {canCreate && (
        <form onSubmit={handleUploadSubmit} className="bg-white/95 border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#0284C7]" />
            <h3 className="text-sm font-bold text-slate-900">Unggah & Simpan Berkas Baru (Maks. 5 MB)</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pilih Berkas (.xlsx, .csv, .pdf, .docx, gambar)</label>
              <input
                key={fileInputKey}
                type="file"
                accept=".xlsx,.xls,.csv,.pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setUploadFileObj(f);
                  if (f && !title.trim()) {
                    setTitle(f.name.replace(/\.[^/.]+$/, ''));
                  }
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Judul / Nama Dokumen</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mis. Nilai UAS Pendidikan Pancasila VIII"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kategori / Modul</label>
              <select
                value={moduleKey}
                onChange={(e) => setModuleKey(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(MODULE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mata Pelajaran (Opsional)</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {user.role !== 'guru' || (user.subject_ids || []).length === 0 ? (
                  <option value="">Umum / Semua Mapel</option>
                ) : null}
                {allowedSubjectsForWrite.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kelas (Opsional)</label>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Semua Kelas / Umum</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Keterangan / Catatan</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Catatan versi berkas, semester, atau isi dokumen..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy || !uploadFileObj}
                className="w-full py-2 px-4 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {busy ? 'Menyimpan...' : 'Simpan ke Penyimpan Berkas'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & File Table */}
      <div className="bg-white/95 border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadFiles();
            }}
            className="relative flex-1 min-w-[220px] flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari judul berkas, nama file, atau pengunggah..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-[#17325C] text-white text-xs font-semibold"
            >
              Cari
            </button>
          </form>

          <select
            value={filterModule}
            onChange={(e) => setFilterModule(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Semua Kategori</option>
            {Object.entries(MODULE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Semua Mata Pelajaran</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 text-left font-semibold">Judul & Keterangan</th>
                <th className="py-3 px-4 text-left font-semibold">Nama Berkas</th>
                <th className="py-3 px-4 text-left font-semibold">Kategori / Mapel</th>
                <th className="py-3 px-4 text-right font-semibold">Ukuran</th>
                <th className="py-3 px-4 text-left font-semibold">Pengunggah & Pembaruan</th>
                <th className="py-3 px-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Memuat daftar berkas tersimpan...
                  </td>
                </tr>
              ) : files.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada berkas tersimpan. Unggah berkas di atas atau unggah spreadsheet dari modul mana pun agar tersimpan otomatis di sini.
                  </td>
                </tr>
              ) : (
                files.map((f) => {
                  const editable = canModifyRecord(f);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="font-semibold text-[#17325C] flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
                          <span className="truncate">{f.title}</span>
                        </div>
                        {f.description && (
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{f.description}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700">{f.file_name}</td>
                      <td className="py-3 px-4">
                        <div className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                          {MODULE_LABELS[f.module_key] || f.module_key}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {f.subject_name || 'Umum'}
                          {f.class_name ? ` · Kelas ${f.class_name}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatBytes(f.size_bytes)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div className="font-medium text-slate-800">{f.uploaded_by_name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{f.updated_at}</div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await downloadAuthenticatedFile(`/api/files/${f.id}/download`, f.file_name);
                              } catch (err) {
                                showMsg(false, (err as Error).message);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5 text-[#0284C7]" />
                            Unduh
                          </button>

                          {editable && (
                            <button
                              type="button"
                              onClick={() => openEditModal(f)}
                              className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}

                          {editable &&
                            (confirmDeleteId === f.id ? (
                              <span className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDelete(f.id)}
                                  className="px-2 py-0.5 rounded bg-red-700 text-white text-[11px] font-semibold"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-0.5 text-[11px] text-slate-600"
                                >
                                  Batal
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(f.id)}
                                className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                                title="Hapus Berkas"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit File Modal */}
      {editingFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#17325C]">Edit Berkas & Metadata</h3>
                <p className="text-[11px] text-slate-500 mt-0.5 font-mono">{editingFile.file_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingFile(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Judul Dokumen</label>
                <input
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kategori / Modul</label>
                  <select
                    value={editModuleKey}
                    onChange={(e) => setEditModuleKey(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(MODULE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
                  <select
                    value={editSubjectId}
                    onChange={(e) => setEditSubjectId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {user.role !== 'guru' || (user.subject_ids || []).length === 0 ? (
                      <option value="">Umum / Semua Mapel</option>
                    ) : null}
                    {allowedSubjectsForWrite.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kelas</label>
                <select
                  value={editClassId}
                  onChange={(e) => setEditClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Semua Kelas / Umum</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Kelas {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Keterangan / Deskripsi</label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Ganti Isi Berkas (Opsional — biarkan kosong jika hanya mengubah keterangan)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg"
                  onChange={(e) => setEditReplacementFile(e.target.files?.[0] || null)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingFile(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
