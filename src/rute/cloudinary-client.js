// POST /api/cloudinary-client: nama cloud dan upload preset Cloudinary (keduanya bukan rahasia) untuk unggah PDF asli kitab dari browser admin.
// Mengikuti pola /api/drive-client. Khusus admin: hanya admin yang mengimpor kitab dan menyimpan PDF-nya (src/kitabBerkas.js).
import { route, authenticateAdmin } from '../platform.js';
import { konfigCloudinary } from '../kitabBerkas.js';

export default route(async (req) => {
  await authenticateAdmin(req);
  return konfigCloudinary(process.env);
});
