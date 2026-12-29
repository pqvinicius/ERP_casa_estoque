function createBackup() {
  return measureExecution_('createBackup',function(){
    var ss=spreadsheet_(),source=DriveApp.getFileById(ss.getId()),stamp=Utilities.formatDate(now_(),APP.TIME_ZONE,'yyyy-MM-dd_HHmm'),name=ss.getName()+' — Backup '+stamp;
    var folderId=text_(configMap_().BACKUP_FOLDER_ID),copy;
    if(folderId) copy=source.makeCopy(name,DriveApp.getFolderById(folderId));
    else copy=source.makeCopy(name);
    return {file_id:copy.getId(),name:copy.getName(),url:copy.getUrl(),created_at:isoDateTime_(now_())};
  });
}

function createWeeklyBackupTrigger() {
  var handler='createBackup',existing=ScriptApp.getProjectTriggers().filter(function(trigger){return trigger.getHandlerFunction()===handler;});
  if(existing.length) return {created:false,message:'O trigger semanal já existe.'};
  var trigger=ScriptApp.newTrigger(handler).timeBased().everyWeeks(1).atHour(3).create();
  return {created:true,trigger_id:trigger.getUniqueId(),message:'Trigger semanal criado para aproximadamente 03:00.'};
}

function removeWeeklyBackupTrigger() {
  var removed=0;ScriptApp.getProjectTriggers().forEach(function(trigger){if(trigger.getHandlerFunction()==='createBackup'){ScriptApp.deleteTrigger(trigger);removed++;}});
  return {removed:removed};
}
