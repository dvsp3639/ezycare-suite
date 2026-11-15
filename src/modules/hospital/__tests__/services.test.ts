import { describe,it,expect,vi,beforeEach } from 'vitest';
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
import {saveHospitalProfile,publishHospitalProfile} from '../services';
const draft:any={basic:{},branding:{displayName:'Synthetic'},contact:{},compliance:{},signatures:{},gallery:[],facilities:[],departments:[],doctors:[],patientApp:{},documents:{}};
beforeEach(()=>rpc.mockReset());
describe('confirmed profile writes',()=>{
 it('sends selected hospital and expected version to the transaction',async()=>{rpc.mockResolvedValue({data:{id:'p'},error:null});await saveHospitalProfile('h',draft,'stamp');expect(rpc).toHaveBeenCalledWith('save_hospital_setup',expect.objectContaining({_hospital_id:'h',_expected_updated_at:'stamp'}));});
 it('does not report success when no saved record returned',async()=>{rpc.mockResolvedValue({data:null,error:null});await expect(saveHospitalProfile('h',draft,null)).rejects.toThrow('not confirmed');});
 it('propagates write failures',async()=>{rpc.mockResolvedValue({data:null,error:new Error('Permission denied')});await expect(saveHospitalProfile('h',draft,null)).rejects.toThrow('Permission denied');});
 it('requires publication state to match requested action',async()=>{rpc.mockResolvedValue({data:{id:'p',published:false},error:null});await expect(publishHospitalProfile('h','stamp',true)).rejects.toThrow('not confirmed');});
});
