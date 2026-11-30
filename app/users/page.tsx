"use client"

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/context/SessionContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Users, Search, Plus, Edit2, Trash2, ArrowLeft, Loader2, Save, X, AlertTriangle, RefreshCw
} from 'lucide-react';
import AppNavbar from '@/components/AppNavbar';
import {
    fetchUserCabangList, createUserCabang, updateUserCabang, deleteUserCabang,
    fetchMasterBranches, triggerMasterBranchSync, triggerMasterStoreSync, type MasterBranchItem
} from '@/lib/api';
import { BRANCH_TO_ULOK, getParentBranch } from '@/lib/constants';

// Role yang tersedia sesuai instruksi
const JABATAN_OPTIONS = [
    'BRANCH BUILDING & MAINTENANCE MANAGER',
    'BUILDING & MAINTENANCE REGIONAL MANAGER',
    'BUILDING MAINTENANCE & ENERGY SYSTEM MANAGER',
    'BUILDING & MAINTENANCE GENERAL MANAGER',
    'STORE & BRANCH CONTROLLING SPECIALIST',
    'BUILDING & MAINTENANCE SUPER HUMAN',
    'BRANCH BUILDING COORDINATOR',
    'BRANCH BUILDING SUPPORT',
    'BRANCH MANAGER',
    'PROJECT PLANNING & DEVELOPMENT SPECIALIST',
    'PROJECT PLANNING & DEVELOPMENT MANAGER',
    'KONTRAKTOR',
    'DIREKTUR KONTRAKTOR'
];

// Daftar cabang dari constants + HEAD OFFICE
const CABANG_OPTIONS = Array.from(new Set([
    'HEAD OFFICE',
    ...Object.keys(BRANCH_TO_ULOK)
])).sort();

const PARENT_CABANG_OPTIONS = Array.from(new Set(CABANG_OPTIONS.map(b => getParentBranch(b)))).sort();

export default function UsersPage() {
    const router = useRouter();

    // --- AUTH ---
    const [userInfo, setUserInfo] = useState({ name: '', role: '', cabang: '', email: '' });

    // --- DATA ---
    const [users, setUsers] = useState<any[]>([]);
    const [masterBranches, setMasterBranches] = useState<MasterBranchItem[]>([]);
    const [isSyncingBranches, setIsSyncingBranches] = useState(false);
    const [isSyncingStores, setIsSyncingStores] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [filterCabang, setFilterCabang] = useState('');
    const [filterJabatan, setFilterJabatan] = useState('');

    // --- MODAL / FORM ---
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editingManagedBySso, setEditingManagedBySso] = useState(false);
    const [formData, setFormData] = useState({
        cabang: '',
        email_sat: '',
        nama_lengkap: '',
        employee_id: '',
        jabatan: '',
        nama_pt: ''
    });
    
    // Simpan ID user saat edit
    const [editId, setEditId] = useState<number | null>(null);

    // --- TOAST ---
    const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    // --- DELETE MODAL ---
    const [deleteModal, setDeleteModal] = useState<{ id: number; nama: string } | null>(null);

    // =========================================================================
    // INIT & AUTH
    // =========================================================================
    const { user } = useSession();

    useEffect(() => {
        if (!user) return;

        const { role, email, cabang, namaLengkap, isHO, isSuperHuman, isRegionalManager, isStoreControlling } = user;

        if (!isHO && !isSuperHuman && !isRegionalManager && !isStoreControlling) {
            router.push('/dashboard');
            return;
        }

        setUserInfo({ name: namaLengkap.toUpperCase(), role, cabang, email });
        loadMasterBranches();
        loadUsers(searchQuery, isHO && !isSuperHuman && !isRegionalManager ? 'HEAD OFFICE' : filterCabang, filterJabatan);
    }, [user, router]);

    const loadMasterBranches = async () => {
        try {
            const res = await fetchMasterBranches({ activeOnly: true });
            if (Array.isArray(res.data) && res.data.length > 0) {
                setMasterBranches(res.data);
            }
        } catch {
            // Fallback ke CABANG_OPTIONS bila master cabang belum tersinkronisasi
        }
    };

    const handleSyncBranches = async () => {
        if (!canEditUsers || isSyncingBranches) return;
        setIsSyncingBranches(true);
        try {
            const res = await triggerMasterBranchSync();
            await Promise.all([loadMasterBranches(), loadUsers(searchQuery, filterCabang, filterJabatan)]);
            const unmappedCount = res.data.unmappedBranches?.length ?? 0;
            const summaryMsg = unmappedCount > 0
                ? `Sinkronisasi selesai: ${res.data.branchesSynced} cabang, ${unmappedCount} nama belum terpetakan.`
                : `Sinkronisasi selesai: ${res.data.branchesSynced} cabang.`;
            showToast(summaryMsg, 'success');
        } catch (err: any) {
            showToast(err.message || 'Gagal sinkronisasi master cabang.', 'error');
        } finally {
            setIsSyncingBranches(false);
        }
    };

    const handleSyncStores = async () => {
        if (!canEditUsers || isSyncingStores) return;
        setIsSyncingStores(true);
        try {
            const res = await triggerMasterStoreSync();
            showToast(`Sinkronisasi selesai: ${res.data.storesSynced} toko.`, 'success');
        } catch (err: any) {
            showToast(err.message || 'Gagal sinkronisasi master toko.', 'error');
        } finally {
            setIsSyncingStores(false);
        }
    };

    const showToast = (msg: string, type: 'success' | 'error') => {
        setToast({ msg, type });
        setTimeout(() => setToast(null), 3000);
    };

    // =========================================================================
    // LOAD DATA
    // =========================================================================
    const loadUsers = async (searchStr: string = searchQuery, cabang: string = filterCabang, jabatan: string = filterJabatan) => {
        setIsLoading(true);
        try {
            const scopedCabang = user?.isHO && !user?.isSuperHuman && !user?.isRegionalManager ? 'HEAD OFFICE' : cabang;
            const res = await fetchUserCabangList({ search: searchStr, cabang: scopedCabang, jabatan, include_branch_scope: true });
            setUsers(res.data || []);
        } catch (err: any) {
            showToast(err.message || 'Gagal memuat data user.', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        loadUsers(searchQuery, filterCabang, filterJabatan);
    };

    // =========================================================================
    // FORM HANDLERS
    // =========================================================================
    const canEditUsers = user?.isSuperHuman || user?.isStoreControlling;

    const openAddForm = () => {
        if (!canEditUsers) {
            showToast('Anda tidak memiliki akses untuk menambah user.', 'error');
            return;
        }
        setIsEditing(false);
        setEditingManagedBySso(false);
        setFormData({ cabang: '', email_sat: '', nama_lengkap: '', employee_id: '', jabatan: '', nama_pt: '' });
        setIsFormOpen(true);
    };

    const openEditForm = (targetUser: any) => {
        if (!canEditUsers) {
            showToast('Anda tidak memiliki akses untuk mengubah user.', 'error');
            return;
        }
        setIsEditing(true);
        setEditId(targetUser.id);
        setEditingManagedBySso(Boolean(targetUser.sparta_user_id));
        setFormData({
            cabang: targetUser.cabang,
            email_sat: targetUser.email_sat,
            nama_lengkap: targetUser.nama_lengkap || '',
            employee_id: targetUser.employee_id || '',
            jabatan: targetUser.jabatan || '',
            nama_pt: targetUser.nama_pt || ''
        });
        setIsFormOpen(true);
    };

    const handleSave = async () => {
        if (!canEditUsers) {
            showToast('Anda tidak memiliki akses untuk menyimpan user.', 'error');
            return;
        }
        if (!formData.cabang || !formData.email_sat) {
            showToast('Cabang dan Email wajib diisi!', 'error');
            return;
        }

        setIsProcessing(true);
        try {
            if (isEditing && editId) {
                // PUT /api/user-cabang/:id
                const updatePayload: any = {};
                if (formData.cabang) updatePayload.cabang = formData.cabang;
                if (formData.jabatan) updatePayload.jabatan = formData.jabatan;
                if (formData.nama_pt) updatePayload.nama_pt = formData.nama_pt;
                if (!editingManagedBySso) {
                    if (formData.email_sat) updatePayload.email_sat = formData.email_sat;
                    if (formData.nama_lengkap) updatePayload.nama_lengkap = formData.nama_lengkap;
                    updatePayload.employee_id = formData.employee_id.trim() || null;
                }
                await updateUserCabang(editId, updatePayload);
                showToast('Data user berhasil diperbarui!', 'success');
            } else {
                // POST /api/user-cabang
                const createPayload: any = {
                    cabang: formData.cabang,
                    email_sat: formData.email_sat,
                    nama_lengkap: formData.nama_lengkap || undefined,
                    jabatan: formData.jabatan || undefined,
                    nama_pt: formData.nama_pt || undefined
                };
                if (formData.employee_id.trim()) {
                    createPayload.employee_id = formData.employee_id.trim();
                }
                await createUserCabang(createPayload);
                showToast('User berhasil ditambahkan!', 'success');
            }
            setIsFormOpen(false);
            loadUsers(searchQuery);
        } catch (err: any) {
            showToast(err.message || 'Terjadi kesalahan saat menyimpan.', 'error');
        } finally {
            setIsProcessing(false);
        }
    };

    // =========================================================================
    // DELETE HANDLER
    // =========================================================================
    const confirmDelete = async () => {
        if (!canEditUsers) {
            showToast('Anda tidak memiliki akses untuk menghapus user.', 'error');
            return;
        }
        if (!deleteModal) return;
        setIsProcessing(true);
        try {
            await deleteUserCabang(deleteModal.id);
            showToast('User berhasil dihapus!', 'success');
            setDeleteModal(null);
            loadUsers(searchQuery);
        } catch (err: any) {
            showToast(err.message || 'Gagal menghapus user.', 'error');
        } finally {
            setIsProcessing(false);
        }
    };

    // =========================================================================
    // RENDER
    // =========================================================================
    if (isLoading && users.length === 0) {
        return (
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-4" />
                <p className="text-slate-500">Memuat manajemen user...</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800">
            {/* TOAST */}
            {toast && (
                <div className={`fixed top-4 right-4 z-9999 px-4 py-3 rounded-xl shadow-lg border-2 flex items-center gap-3 ${toast.type === 'success' ? 'bg-emerald-600 border-emerald-700 text-white' : 'bg-red-600 border-red-700 text-white'}`}>
                    {toast.type === 'success' ? <Users className="w-5 h-5 text-white" /> : <X className="w-5 h-5 text-white" />}
                    <p className="text-sm font-semibold">{toast.msg}</p>
                </div>
            )}

            {/* SIDEBAR / HEADER */}
            <AppNavbar 
                title="SPARTA"
                showBackButton={true}
                backHref="/dashboard"
            />

            {/* MAIN CONTENT */}
            <main className="flex-1 flex flex-col overflow-hidden p-4 md:p-6 min-w-0">
                {/* Header */}
                <div className="bg-white rounded-2xl shadow-sm border-2 border-slate-300 p-5 shrink-0 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center text-white shrink-0">
                            <Users className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold text-slate-800">Manajemen User Cabang</h1>
                            <p className="text-sm text-slate-600">Kelola akses aplikasi dan cakupan cabang</p>
                        </div>
                    </div>
                    {/* Tambah User & Sync Cabang untuk Super Human atau Store & Branch Controlling */}
                    {canEditUsers && (
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            <Button
                                type="button"
                                onClick={handleSyncBranches}
                                disabled={isSyncingBranches}
                                className="bg-white border-2 border-blue-600 text-blue-600 hover:bg-blue-600 hover:text-white rounded-xl h-10 px-4 font-bold shrink-0"
                            >
                                <RefreshCw className={`w-4 h-4 mr-2 ${isSyncingBranches ? 'animate-spin' : ''}`} />
                                {isSyncingBranches ? 'Menyinkronkan...' : 'Sync Cabang'}
                            </Button>
                            <Button
                                type="button"
                                onClick={handleSyncStores}
                                disabled={isSyncingStores}
                                className="bg-white border-2 border-emerald-600 text-emerald-700 hover:bg-emerald-600 hover:text-white rounded-xl h-10 px-4 font-bold shrink-0"
                            >
                                <RefreshCw className={`w-4 h-4 mr-2 ${isSyncingStores ? 'animate-spin' : ''}`} />
                                {isSyncingStores ? 'Menyinkronkan...' : 'Sync Toko'}
                            </Button>
                            <Button onClick={openAddForm} className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-sm h-10 px-5 font-bold shrink-0">
                                <Plus className="w-4 h-4 mr-2" />
                                Tambah User
                            </Button>
                        </div>
                    )}
                    {!canEditUsers && user?.isHO && (
                        <span className="text-xs font-bold bg-amber-600 text-white px-3 py-1.5 rounded-full">
                            View Only
                        </span>
                    )}
                </div>

                {/* Toolbar */}
                <div className="bg-white rounded-2xl shadow-sm border-2 border-slate-300 p-3 shrink-0 flex flex-col md:flex-row gap-3 mb-4">
                    <form onSubmit={handleSearch} className="flex-1 relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                        <input
                            type="text"
                            placeholder="Cari nama, NIK, email, cabang, atau jabatan..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600 transition-all"
                        />
                        {searchQuery && (
                            <button type="button" onClick={() => { setSearchQuery(''); loadUsers('', filterCabang, filterJabatan); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700">
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </form>

                    <div className="flex gap-2 shrink-0">
                        <select
                            className="w-36 md:w-44 p-2 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                            value={filterCabang}
                            onChange={(e) => {
                                setFilterCabang(e.target.value);
                                loadUsers(searchQuery, e.target.value, filterJabatan);
                            }}
                        >
                            <option value="">Semua Cabang</option>
                            {PARENT_CABANG_OPTIONS.map(c => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>
                        
                        <select 
                            value={filterJabatan} 
                            onChange={(e) => {
                                setFilterJabatan(e.target.value);
                                loadUsers(searchQuery, filterCabang, e.target.value);
                            }}
                            className="w-36 md:w-44 p-2 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                        >
                            <option value="">Semua Jabatan</option>
                            {JABATAN_OPTIONS.map(j => (
                                <option key={j} value={j}>{j}</option>
                            ))}
                        </select>
                        
                        <Button type="button" onClick={() => loadUsers(searchQuery, filterCabang, filterJabatan)} className="h-10.5 bg-white border-2 border-blue-600 text-blue-600 hover:bg-blue-600 hover:text-white font-bold rounded-xl">
                            Cari
                        </Button>
                    </div>
                </div>

                {/* Table / List */}
                <div className="flex-1 overflow-auto bg-white rounded-2xl shadow-sm border-2 border-slate-300 custom-scrollbar">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center h-full p-8 text-slate-500">
                            <Loader2 className="w-8 h-8 animate-spin mb-4" />
                            <p>Memuat data user...</p>
                        </div>
                    ) : users.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full p-8 text-slate-500">
                            <Users className="w-12 h-12 mb-4" />
                            <p>Tidak ada data user ditemukan.</p>
                        </div>
                    ) : (
                        <table className="w-full text-left text-sm whitespace-nowrap">
                            <thead className="bg-slate-100 sticky top-0 z-10 border-b-2 border-slate-300">
                                <tr>
                                    <th className="px-6 py-4 font-bold text-slate-700 uppercase text-xs tracking-wider">User Info</th>
                                    <th className="px-6 py-4 font-bold text-slate-700 uppercase text-xs tracking-wider">Jabatan & PT</th>
                                    <th className="px-6 py-4 font-bold text-slate-700 uppercase text-xs tracking-wider">Cabang</th>
                                    <th className="px-6 py-4 font-bold text-slate-700 uppercase text-xs tracking-wider">Status</th>
                                    <th className="px-6 py-4 font-bold text-slate-700 uppercase text-xs tracking-wider text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {users.map((u, idx) => (
                                    <tr key={`${u.cabang}-${u.email_sat}-${idx}`} className="bg-white hover:bg-slate-100 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-slate-900">{u.nama_lengkap || '-'}</span>
                                                    {u.sparta_user_id && (
                                                        <span className="inline-flex items-center rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                                            Dikelola SSO
                                                        </span>
                                                    )}
                                                </div>
                                                <span className="text-slate-600 text-xs mt-0.5">{u.email_sat}</span>
                                                {u.employee_id && (
                                                    <span className="text-slate-500 text-xs mt-0.5">NIK: {u.employee_id}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <span className="font-semibold text-slate-800">{u.jabatan || '-'}</span>
                                                <span className="text-slate-600 text-xs mt-0.5 max-w-50 truncate" title={u.nama_pt}>{u.nama_pt || '-'}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <Badge className="bg-slate-800 text-white font-bold px-2.5 py-0.5">
                                                {u.branch_code ? `${u.cabang} (${u.branch_code})` : u.cabang}
                                            </Badge>
                                        </td>
                                        <td className="px-6 py-4">
                                            {u.is_active === false ? (
                                                <span className="inline-flex items-center rounded-md bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
                                                    Nonaktif
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center rounded-md bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                                                    Aktif
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <div className="flex justify-end gap-2">
                                                {canEditUsers && (
                                                    <>
                                                        <Button onClick={() => openEditForm(u)} className="h-8 w-8 p-0 rounded-lg bg-white border-2 border-amber-600 text-amber-600 hover:bg-amber-600 hover:text-white">
                                                            <Edit2 className="w-4 h-4" />
                                                        </Button>
                                                        <Button onClick={() => setDeleteModal({ id: u.id, nama: u.nama_lengkap || u.email_sat })} className="h-8 w-8 p-0 rounded-lg bg-white border-2 border-red-600 text-red-600 hover:bg-red-600 hover:text-white">
                                                            <Trash2 className="w-4 h-4" />
                                                        </Button>
                                                    </>
                                                )}
                                                {!canEditUsers && (
                                                    <span className="text-xs text-slate-400 italic">—</span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </main>

            {/* FORM MODAL */}
            {isFormOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
                    <Card className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden border-2 border-slate-300">
                        <div className="px-6 py-4 border-b-2 border-slate-200 flex justify-between items-center bg-slate-100">
                            <div className="flex items-center gap-2">
                                <h2 className="text-lg font-bold text-slate-900">
                                    {isEditing ? 'Edit User Cabang' : 'Tambah User Cabang'}
                                </h2>
                                {editingManagedBySso && (
                                    <span className="inline-flex items-center rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                        Dikelola SSO
                                    </span>
                                )}
                            </div>
                            <button onClick={() => setIsFormOpen(false)} className="text-slate-500 hover:text-slate-700">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <CardContent className="p-6 space-y-4 bg-white">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-slate-700 uppercase">Cabang *</label>
                                <select 
                                    value={formData.cabang} 
                                    onChange={e => setFormData({ ...formData, cabang: e.target.value })}
                                    className="w-full p-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                                >
                                    <option value="">-- Pilih Cabang --</option>
                                    {masterBranches.length > 0 ? (
                                        <>
                                            {formData.cabang && !masterBranches.some(b => b.name.toUpperCase() === formData.cabang.toUpperCase()) && (
                                                <option value={formData.cabang}>{formData.cabang}</option>
                                            )}
                                            {masterBranches.map(b => (
                                                <option key={b.code} value={b.name}>{b.name} ({b.code})</option>
                                            ))}
                                        </>
                                    ) : (
                                        CABANG_OPTIONS.map(c => (
                                            <option key={c} value={c}>{c}</option>
                                        ))
                                    )}
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-700 uppercase">Email SAT *</label>
                                    {editingManagedBySso && (
                                        <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">Dikelola SSO</span>
                                    )}
                                </div>
                                <input 
                                    type="email"
                                    value={formData.email_sat}
                                    onChange={e => setFormData({ ...formData, email_sat: e.target.value })}
                                    disabled={!!isEditing || editingManagedBySso}
                                    placeholder="contoh@alfamart.co.id"
                                    className="w-full p-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600 disabled:bg-slate-200 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-700 uppercase">Nama Lengkap</label>
                                    {editingManagedBySso && (
                                        <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">Dikelola SSO</span>
                                    )}
                                </div>
                                <input 
                                    type="text"
                                    value={formData.nama_lengkap}
                                    onChange={e => setFormData({ ...formData, nama_lengkap: e.target.value })}
                                    disabled={editingManagedBySso}
                                    placeholder="Masukkan nama lengkap"
                                    className="w-full p-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600 disabled:bg-slate-200 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-700 uppercase">NIK</label>
                                    {editingManagedBySso && (
                                        <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">Dikelola SSO</span>
                                    )}
                                </div>
                                <input 
                                    type="text"
                                    value={formData.employee_id}
                                    onChange={e => setFormData({ ...formData, employee_id: e.target.value })}
                                    disabled={editingManagedBySso}
                                    placeholder="Opsional untuk kontraktor"
                                    className="w-full p-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600 disabled:bg-slate-200 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-slate-700 uppercase">Jabatan</label>
                                <select 
                                    value={formData.jabatan} 
                                    onChange={e => setFormData({ ...formData, jabatan: e.target.value })}
                                    className="w-full p-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                                >
                                    <option value="">-- Pilih Jabatan --</option>
                                    {JABATAN_OPTIONS.map(j => (
                                        <option key={j} value={j}>{j}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-slate-700 uppercase">Nama PT</label>
                                <input 
                                    type="text"
                                    value={formData.nama_pt}
                                    onChange={e => setFormData({ ...formData, nama_pt: e.target.value })}
                                    placeholder="Misal: PT Sumber Alfaria Trijaya Tbk"
                                    className="w-full p-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                                />
                            </div>
                        </CardContent>
                        <div className="px-6 py-4 border-t-2 border-slate-200 flex justify-end gap-3 bg-slate-100">
                            <Button onClick={() => setIsFormOpen(false)} className="rounded-xl font-bold bg-white border-2 border-slate-400 text-slate-700 hover:bg-slate-700 hover:text-white">
                                Batal
                            </Button>
                            <Button onClick={handleSave} disabled={isProcessing} className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-sm min-w-25">
                                {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Save className="w-4 h-4 mr-2" /> Simpan</>}
                            </Button>
                        </div>
                    </Card>
                </div>
            )}

            {/* DELETE CONFIRMATION MODAL */}
            {deleteModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
                    <Card className="w-full max-w-sm bg-white rounded-2xl shadow-xl overflow-hidden border-2 border-slate-300">
                        <div className="p-6 text-center bg-white">
                            <div className="w-14 h-14 bg-red-600 text-white rounded-full flex items-center justify-center mx-auto mb-4">
                                <AlertTriangle className="w-7 h-7" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-900 mb-2">Konfirmasi Hapus</h3>
                            <p className="text-sm text-slate-600 mb-6">
                                Apakah Anda yakin ingin menghapus user <br />
                                <strong className="text-slate-900">{deleteModal.nama}</strong>?
                            </p>
                            <div className="flex gap-3 w-full">
                                <Button onClick={() => setDeleteModal(null)} className="flex-1 rounded-xl font-bold bg-white border-2 border-slate-400 text-slate-700 hover:bg-slate-700 hover:text-white">
                                    Batal
                                </Button>
                                <Button onClick={confirmDelete} disabled={isProcessing} className="flex-1 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold shadow-sm">
                                    {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Hapus User'}
                                </Button>
                            </div>
                        </div>
                    </Card>
                </div>
            )}
        </div>
    );
}
