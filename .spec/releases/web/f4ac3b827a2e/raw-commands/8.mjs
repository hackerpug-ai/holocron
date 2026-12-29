import {withCockpit,withLocalArchive} from './product/packages/web/e2e/oc-library-names-writer/local-stack.mjs'
import {resolve} from 'node:path'
const emit=(phase,fields)=>console.log(JSON.stringify({phase,...fields}))
await withLocalArchive(async archive=>{
 if(new URL(archive.originUrl).hostname!=='127.0.0.1')throw Error('local fixture required')
 await withCockpit(archive,async({page})=>{
 for(const [name,editor,title] of [['laptop','fulcrum','Mountain record'],['fulcrum','laptop','Orchard record']]){
 const {documentId,writer}=await archive[name]('store_document',{title,content:'Synthetic notes'})
 emit('save',{name,title,documentId,writer})
 const id={documentId}
 for(const phase of ['initial','edit','share','withdraw']){
 if(phase==='edit')await archive[editor]('update_document',{...id,content:'Revised notes'})
 if(phase==='share')await archive[editor]('share_document',id)
 if(phase==='withdraw')await archive[editor]('unshare_document',id)
 const obj=await archive.read('get_document',id)
 emit(phase,{name,editor,documentId,title:obj.title,writer:obj.writer,content:obj.content,isPublic:obj.isPublic,hasShareToken:!!obj.shareToken})
 }
 await page.goto('/library')
 const row=page.locator('[data-document-id="'+documentId+'"]')
 emit('withdrawn row',{name,documentId,text:await row.innerText()})
 await page.screenshot({path:resolve('bundle/images/withdrawn-row-'+name+'.png')})
 await row.getByRole('link',{name:title}).click()
 const band=page.locator('[data-provenance-band]')
 emit('withdrawn header',{name,documentId,title:await page.locator('h1.reading-title').innerText(),text:await band.innerText()})
 await page.screenshot({path:resolve('bundle/images/withdrawn-header-'+name+'.png')})
 }
 })
})
