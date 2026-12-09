import {expect,it} from 'vitest';
import {folderPath,folderLabel,orderFolders,isFolderWithin} from '../src/lib/material-folders';
it('builds folder paths and orders descendants under their parent without looping',()=>{
 const folders=[{id:'heart',title:'Heart',parentId:'anatomy'},{id:'anatomy',title:'Human anatomy',parentId:null},{id:'bio',title:'Biology',parentId:null}];
 expect(orderFolders(folders).map(f=>f.id)).toEqual(['anatomy','heart','bio']);
 expect(folderLabel(folders,'heart')).toBe('Human anatomy / Heart');
 expect(isFolderWithin(folders,'heart','anatomy')).toBe(true);
 expect(isFolderWithin(folders,'bio','anatomy')).toBe(false);
 expect(folderPath([{id:'a',title:'A',parentId:'b'},{id:'b',title:'B',parentId:'a'}],'a')).toHaveLength(2);
});
